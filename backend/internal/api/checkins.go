package api

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"github.com/machinenova/checkin/backend/internal/places"
)

type voter struct {
	NationalID    string  `json:"national_id"`
	Name          string  `json:"name"`
	Sex           string  `json:"sex"`
	DOB           string  `json:"dob"`
	Age           int     `json:"age"`
	County        string  `json:"county"`
	Constituency  string  `json:"constituency"`
	Ward          string  `json:"ward"`
	PollingCenter *string `json:"polling_center,omitempty"`
	// RegisteredOn is the voter registration date (voter-register matches only).
	RegisteredOn *string `json:"registered_on,omitempty"`
	// Source is which reference resolved the ID: sourceVoterRegister or sourceIDRegistry.
	Source string `json:"source"`
	// Home is where the person comes from per their national ID record (NRB), for any match
	// the ID records know — shown when someone is outside the event/drive area.
	Home *homeArea `json:"home,omitempty"`
}

type homeArea struct {
	County      *string `json:"county,omitempty"`
	SubCounty   *string `json:"sub_county,omitempty"`
	Division    *string `json:"division,omitempty"`
	Location    *string `json:"location,omitempty"`
	SubLocation *string `json:"sub_location,omitempty"`
	Village     *string `json:"village,omitempty"`
}

// tidy puts NRB upper-case names into display case (county names into their official form).
func (h *homeArea) tidy() {
	if h.County != nil {
		c := places.CountyName(*h.County)
		h.County = &c
	}
	for _, f := range []**string{&h.SubCounty, &h.Division, &h.Location, &h.SubLocation, &h.Village} {
		if *f != nil {
			t := places.TitleCase(**f)
			*f = &t
		}
	}
}

func str(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

const (
	sourceVoterRegister = "voter_register"
	sourceIDRegistry    = "id_registry"
)

// registerLookup resolves an ID against the voter register, falling back to the national
// ID registry (NRB). It returns nil when neither knows the ID.
func (s *Server) registerLookup(ctx context.Context, nationalID string) (*voter, error) {
	var v voter
	var name, sex *string
	var dob, regOn *time.Time
	var pc string
	err := s.db.QueryRow(ctx, `
		SELECT national_id, name, sex, dob, county, constituency, ward, polling_center, registered_on
		FROM register_voters WHERE national_id IN ($1, $2)
		ORDER BY national_id = $1 DESC LIMIT 1`, nationalID, registryKey(nationalID)).
		Scan(&v.NationalID, &name, &sex, &dob, &v.County, &v.Constituency, &v.Ward, &pc, &regOn)
	if err == nil {
		v.PollingCenter = &pc
		v.Source = sourceVoterRegister
		if regOn != nil {
			d := regOn.Format(time.DateOnly)
			v.RegisteredOn = &d
		}
		// Home area from the ID records; also fills identity some register rows lack.
		id, err := s.idRegistryLookup(ctx, nationalID)
		if err != nil {
			return nil, err
		}
		if id != nil {
			v.Home = id.Home
		}
		if name == nil || sex == nil || dob == nil {
			if id != nil {
				if name == nil {
					name = &id.Name
				}
				if sex == nil && id.Sex != "" {
					sex = &id.Sex
				}
				if dob == nil && id.DOB != "" {
					if t, err := time.Parse(time.DateOnly, id.DOB); err == nil {
						dob = &t
					}
				}
			}
		}
		if name != nil {
			v.Name = *name
		}
		if sex != nil {
			v.Sex = *sex
		}
		if dob != nil {
			v.DOB = dob.Format(time.DateOnly)
			v.Age = ageOn(*dob, time.Now())
		}
		return &v, nil
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return nil, err
	}
	id, err := s.idRegistryLookup(ctx, nationalID)
	if id != nil || err != nil {
		return id, err
	}
	return s.sdicsLookup(ctx, nationalID)
}

func (s *Server) idRegistryLookup(ctx context.Context, nationalID string) (*voter, error) {
	key := registryKey(nationalID)
	if key == "" {
		return nil, nil
	}
	var v voter
	var sex *string
	var dob *time.Time
	h := homeArea{}
	err := s.db.QueryRow(ctx, `
		SELECT name, sex, dob, county, sub_county, division, location, sub_location, village
		FROM id_registry WHERE national_id = $1`, key).
		Scan(&v.Name, &sex, &dob, &h.County, &h.SubCounty, &h.Division, &h.Location, &h.SubLocation, &h.Village)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	h.tidy()
	v.NationalID = nationalID
	v.Source = sourceIDRegistry
	v.Home = &h
	if sex != nil {
		v.Sex = *sex
	}
	if dob != nil {
		v.DOB = dob.Format(time.DateOnly)
		v.Age = ageOn(*dob, time.Now())
	}
	// NRB has no electoral geography. Its county, sub-county and location stand in for
	// county, constituency and ward so records still carry a location; region checks for
	// these records compare county only (see regionMatch).
	v.County = str(h.County)
	v.Constituency = str(h.SubCounty)
	v.Ward = str(h.Location)
	return &v, nil
}

// registryKey normalises an ID for id_registry: digits only, no leading zeros
// (matches cmd/import-idregistry).
func registryKey(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r >= '0' && r <= '9' {
			b.WriteRune(r)
		}
	}
	return strings.TrimLeft(b.String(), "0")
}

// regionMatch decides in/out of region. ID-registry records only know the county reliably.
func regionMatch(source, county, constituency, ward string, aCounty, aConst, aWard *string) bool {
	if source == sourceIDRegistry {
		return inArea(county, "", "", aCounty, nil, nil)
	}
	return inArea(county, constituency, ward, aCounty, aConst, aWard)
}

func ageOn(dob, now time.Time) int {
	age := now.Year() - dob.Year()
	if now.YearDay() < dob.YearDay() {
		age--
	}
	return age
}

// inArea reports whether a location falls within an area; nil area levels match anything.
func inArea(county, constituency, ward string, aCounty, aConst, aWard *string) bool {
	eq := func(a *string, v string) bool { return a == nil || places.Key(*a) == places.Key(v) }
	return eq(aCounty, county) && eq(aConst, constituency) && eq(aWard, ward)
}

type priorRecord struct {
	At    time.Time `json:"at"`
	By    string    `json:"by"`
	Where string    `json:"where,omitempty"`
}

// Lookup statuses, mirroring what operators see in the app.
const (
	statusReady            = "ready"
	statusAlreadyCheckedIn = "already_checked_in"
	statusNotOnList        = "not_on_list"
)

func (s *Server) checkinLookup(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !requireOrg(w, p) {
		return
	}
	nid := normalizeID(r.URL.Query().Get("national_id"))
	if nid == "" {
		writeErr(w, http.StatusBadRequest, "national_id is required")
		return
	}
	e, err := s.loadEvent(r.Context(), p, r.URL.Query().Get("event_id"))
	if errors.Is(err, errNotFound) {
		writeErrCode(w, http.StatusForbidden, "not_assigned", "You are not assigned to this event")
		return
	}
	if err != nil {
		s.internal(w, r, err)
		return
	}
	v, err := s.registerLookup(r.Context(), nid)
	if err != nil {
		s.internal(w, r, err)
		return
	}
	// in_register: a reference register knows this ID (the client can skip manual entry).
	// registered_voter: specifically on the voter register.
	resp := map[string]any{"status": statusReady, "voter": v, "in_register": v != nil,
		"registered_voter": v != nil && v.Source == sourceVoterRegister, "in_region": true}
	if v != nil {
		resp["in_region"] = regionMatch(v.Source, v.County, v.Constituency, v.Ward, e.County, e.Constituency, e.Ward)
	}

	if e.ListOnly {
		var ok bool
		if err := s.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM event_participants WHERE event_id=$1 AND national_id=$2)`,
			e.ID, nid).Scan(&ok); err != nil {
			s.internal(w, r, err)
			return
		}
		if !ok {
			resp["status"] = statusNotOnList
			writeJSON(w, http.StatusOK, resp)
			return
		}
	}

	var prior priorRecord
	err = s.db.QueryRow(r.Context(), `
		SELECT c.checked_in_at, u.name FROM checkins c JOIN users u ON u.id = c.checked_in_by
		WHERE c.event_id = $1 AND c.national_id = $2 AND c.checkin_day = (now() AT TIME ZONE 'Africa/Nairobi')::date`,
		e.ID, nid).Scan(&prior.At, &prior.By)
	if err == nil {
		resp["status"] = statusAlreadyCheckedIn
		resp["previous"] = prior
	} else if !errors.Is(err, pgx.ErrNoRows) {
		s.internal(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

type personInput struct {
	NationalID   string  `json:"national_id"`
	Name         string  `json:"name"`
	Sex          string  `json:"sex"`
	DOB          *string `json:"dob"`
	Phone        *string `json:"phone"`
	County       string  `json:"county"`
	Constituency string  `json:"constituency"`
	Ward         string  `json:"ward"`
	// Set from the registers, never from the request body.
	source string
	home   *homeArea
}

// homeArgs are the home_* column values (all NULL when the ID records don't know the person).
func (in *personInput) homeArgs() []any {
	h := in.home
	if h == nil {
		return []any{nil, nil, nil, nil, nil}
	}
	return []any{h.County, h.SubCounty, h.Location, h.SubLocation, h.Village}
}

// resolve fills blanks from the register and validates the result.
// resolvePerson completes the person from the registers. With strict (mobilization: a voter
// registration record), name, sex and area are required. Check-ins are not strict: the person is
// present, so missing details never refuse the check-in (an unknown area counts as out of region).
func (s *Server) resolvePerson(ctx context.Context, in *personInput, strict bool) (string, error) {
	in.NationalID = normalizeID(in.NationalID)
	if in.NationalID == "" {
		return "national_id is required", nil
	}
	v, err := s.registerLookup(ctx, in.NationalID)
	if err != nil {
		return "", err
	}
	if v != nil {
		in.source = v.Source
		in.home = v.Home
		fill := func(dst *string, src string) {
			if strings.TrimSpace(*dst) == "" {
				*dst = src
			}
		}
		// The registers decide where a known person is from — not what the agent types,
		// so an out-of-area person can't be recorded as local.
		set := func(dst *string, src string) {
			if src != "" {
				*dst = src
			}
		}
		fill(&in.Name, v.Name)
		fill(&in.Sex, v.Sex)
		set(&in.County, v.County)
		set(&in.Constituency, v.Constituency)
		set(&in.Ward, v.Ward)
		if (in.DOB == nil || *in.DOB == "") && v.DOB != "" {
			in.DOB = &v.DOB
		}
	}
	in.Sex = strings.ToUpper(strings.TrimSpace(in.Sex))
	in.Name = strings.TrimSpace(in.Name)
	if strict && (in.Name == "" || (in.Sex != "F" && in.Sex != "M") || in.County == "" || in.Constituency == "" || in.Ward == "") {
		return "name, sex (F/M), county, constituency and ward are required for voters not in the register", nil
	}
	if in.Sex != "F" && in.Sex != "M" {
		in.Sex = "" // unknown: stored as NULL
	}
	if in.DOB != nil && *in.DOB == "" {
		in.DOB = nil
	}
	if in.DOB != nil {
		if _, err := time.Parse(time.DateOnly, *in.DOB); err != nil {
			return "dob must be YYYY-MM-DD", nil
		}
	}
	return "", nil
}

func (s *Server) createCheckin(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !requireOrg(w, p) {
		return
	}
	if !p.OrgActive {
		writeErrCode(w, http.StatusForbidden, "org_inactive", "This organization is inactive")
		return
	}
	if !p.CanOperate() || !p.ModEvents {
		writeErr(w, http.StatusForbidden, "you do not have check-in access")
		return
	}
	var in struct {
		EventID string `json:"event_id"`
		personInput
	}
	if !readJSON(w, r, &in) {
		return
	}
	e, err := s.loadEvent(r.Context(), p, in.EventID)
	if errors.Is(err, errNotFound) {
		writeErrCode(w, http.StatusForbidden, "not_assigned", "You are not assigned to this event")
		return
	}
	if err != nil {
		s.internal(w, r, err)
		return
	}
	if !e.Active {
		writeErrCode(w, http.StatusConflict, "event_closed", "This event is closed")
		return
	}
	vocab, err := s.orgVocabulary(r.Context(), p.OrgID)
	if err != nil {
		s.internal(w, r, err)
		return
	}
	if phoneMissing(vocab, in.Phone) {
		writeErrCode(w, http.StatusBadRequest, "phone_required", "Enter the member's phone number")
		return
	}
	if !normalizePhoneInput(in.Phone) {
		writeErrCode(w, http.StatusBadRequest, "phone_invalid", phoneInvalidMessage)
		return
	}
	if msg, err := s.resolvePerson(r.Context(), &in.personInput, false); err != nil {
		s.internal(w, r, err)
		return
	} else if msg != "" {
		writeErr(w, http.StatusBadRequest, msg)
		return
	}
	if e.ListOnly {
		var ok bool
		if err := s.db.QueryRow(r.Context(), `SELECT EXISTS(SELECT 1 FROM event_participants WHERE event_id=$1 AND national_id=$2)`,
			e.ID, in.NationalID).Scan(&ok); err != nil {
			s.internal(w, r, err)
			return
		}
		if !ok {
			writeErrCode(w, http.StatusForbidden, statusNotOnList, "Not on the participant list")
			return
		}
	}
	inRegion := regionMatch(in.source, in.County, in.Constituency, in.Ward, e.County, e.Constituency, e.Ward)

	var id string
	var at time.Time
	err = s.db.QueryRow(r.Context(), `
		INSERT INTO checkins (org_id, event_id, national_id, name, sex, dob, phone, county, constituency, ward, in_region, checked_in_by,
		                      checked_in_at, checkin_day,
		                      home_county, home_sub_county, home_location, home_sub_location, home_village)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,($13::timestamptz AT TIME ZONE 'Africa/Nairobi')::date,
		        $14,$15,$16,$17,$18)
		RETURNING id, checked_in_at`,
		append([]any{p.OrgID, e.ID, in.NationalID, in.Name, emptyNil(&in.Sex), in.DOB, emptyNil(in.Phone), in.County, in.Constituency, in.Ward,
			inRegion, p.UserID, recordedAt(r)}, in.homeArgs()...)...).Scan(&id, &at)
	if isUniqueViolation(err) {
		writeErrCode(w, http.StatusConflict, statusAlreadyCheckedIn, "Already checked in today")
		return
	}
	if err != nil {
		s.internal(w, r, err)
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"id": id, "checked_in_at": at, "in_region": inRegion, "name": in.Name,
		"home": in.home})
}

type personRecord struct {
	ID                  string    `json:"id"`
	SelectedParticipant *bool     `json:"selected_participant,omitempty"`
	NationalID          string    `json:"national_id"`
	Name                string    `json:"name"`
	Sex                 string    `json:"sex"`
	Age                 *int      `json:"age"`
	AgeGroup            string    `json:"age_group"`
	Phone               *string   `json:"phone"`
	County              string    `json:"county"`
	Constituency        string    `json:"constituency"`
	Ward                string    `json:"ward"`
	InRegion            *bool     `json:"in_region,omitempty"`
	HomeCounty          *string   `json:"home_county,omitempty"`
	HomeLocation        *string   `json:"home_location,omitempty"`
	At                  time.Time `json:"at"`
	By                  string    `json:"by"`
	ByID                string    `json:"by_id"`
	GroupID             string    `json:"group_id"`
	GroupName           string    `json:"group_name"`
	StationCode         string    `json:"station_code"`
	Station             string    `json:"station"`
}

// checkinAgeGroupSQL: the same bands as the event and drive summaries.
const checkinAgeGroupSQL = `CASE WHEN c.dob IS NULL THEN 'Unknown'
	WHEN extract(year FROM age(c.dob)) < 18 THEN 'Under 18'
	WHEN extract(year FROM age(c.dob)) < 25 THEN '18–24' WHEN extract(year FROM age(c.dob)) < 35 THEN '25–34'
	WHEN extract(year FROM age(c.dob)) < 45 THEN '35–44' WHEN extract(year FROM age(c.dob)) < 55 THEN '45–54'
	WHEN extract(year FROM age(c.dob)) < 65 THEN '55–64' ELSE '65+' END`

// checkinRowsSQL: every check-in the caller may see, with its age group,
// before the demographic filters ($1 org, $2 sees all, $3 user, $4 event,
// $5 participant selection).
const checkinRowsSQL = `
	SELECT c.id, c.national_id, c.name, COALESCE(c.sex, '') AS sex,
	       CASE WHEN c.dob IS NOT NULL THEN extract(year FROM age(c.dob))::int END AS age,
	       ` + checkinAgeGroupSQL + ` AS age_group,
	       c.phone, c.county, c.constituency, c.ward, c.in_region, c.home_county, c.home_location,
	       c.checked_in_at, u.name AS by_name, u.id::text AS by_id, e.id::text AS group_id, e.name AS group_name,
	       pp.national_id IS NOT NULL AS selected,
	       COALESCE(e.polling_station_code, '') AS station_code,
	       COALESCE(sr.name, ps.name, e.polling_station_code, '') AS station,
	       c.tribe, COALESCE(c.phone, '') <> '' AS has_phone
	FROM checkins c JOIN users u ON u.id = c.checked_in_by JOIN events e ON e.id = c.event_id
	LEFT JOIN event_participants pp ON pp.event_id = c.event_id AND pp.national_id = c.national_id
	LEFT JOIN sdics_station_roll sr ON sr.code = e.polling_station_code
	LEFT JOIN polling_stations ps ON ps.code = e.polling_station_code
	WHERE c.org_id = $1 AND ($2 OR c.checked_in_by = $3)
	  AND ($4::uuid IS NULL OR c.event_id = $4::uuid)
	  AND ($5::boolean IS NULL OR (pp.national_id IS NOT NULL) = $5)`

// Sort columns; nothing from the request reaches the SQL text.
var checkinSorts = map[string]string{
	"": "checked_in_at", "at": "checked_in_at", "name": "lower(name)", "age": "age", "age_group": "age",
	"sex": "sex", "county": "lower(county)", "constituency": "lower(constituency)", "ward": "lower(ward)",
	"region": "in_region", "home_county": "lower(home_county)", "event": "lower(group_name)", "by": "lower(by_name)",
	"station": "lower(station)", "phone": "has_phone DESC, phone",
}

// checkinScope reads the event and participant filters shared by the list
// and its facets; ok is false once an error has been written.
func checkinScope(w http.ResponseWriter, q url.Values) (event *string, selected *bool, ok bool) {
	switch q.Get("participants") {
	case "selected":
		v := true
		selected = &v
	case "general":
		v := false
		selected = &v
	case "":
	default:
		writeErr(w, http.StatusBadRequest, "invalid participant filter")
		return nil, nil, false
	}
	return nilIfEmpty(q.Get("event_id")), selected, true
}

// listCheckins powers People › Check-ins. Members see only their own records.
// Filters: q (name, ID or phone), event_id, participants, sex, age_group,
// county, constituency, ward, region (in|out), home_county, by (user id),
// station (the event's polling station code), phone (with|without) and
// tribe (only while CHECKIN_TRIBE=on).
// Sort: sort (see checkinSorts) and dir (asc|desc; default newest first).
func (s *Server) listCheckins(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !requireOrg(w, p) {
		return
	}
	q := r.URL.Query()
	limit := any(limitParam(q.Get("limit")))
	if q.Get("export") == "true" {
		if !requireManager(w, p) {
			return
		}
		limit = nil
	}
	event, selected, ok := checkinScope(w, q)
	if !ok {
		return
	}
	order, known := checkinSorts[q.Get("sort")]
	if !known || (q.Get("dir") != "" && q.Get("dir") != "asc" && q.Get("dir") != "desc") {
		writeErr(w, http.StatusBadRequest, "invalid sort")
		return
	}
	dir := "DESC"
	if q.Get("dir") == "asc" || (q.Get("dir") == "" && q.Get("sort") != "" && q.Get("sort") != "at") {
		dir = "ASC"
	}
	var region *bool
	switch q.Get("region") {
	case "in":
		v := true
		region = &v
	case "out":
		v := false
		region = &v
	case "":
	default:
		writeErr(w, http.StatusBadRequest, "invalid region filter")
		return
	}
	member, err := readMemberFilter(q)
	if writeFilterErr(w, err) {
		return
	}
	search := strings.TrimSpace(q.Get("q"))
	args := []any{p.OrgID, p.SeesAll(), p.UserID, event, selected,
		likePattern(search), phoneSearch(search), limit,
		nilIfEmpty(q.Get("sex")), nilIfEmpty(q.Get("age_group")), nilIfEmpty(q.Get("county")),
		nilIfEmpty(q.Get("constituency")), nilIfEmpty(q.Get("ward")), region,
		nilIfEmpty(q.Get("home_county")), nilIfEmpty(q.Get("by")), nilIfEmpty(q.Get("station")),
		member.Tribe, member.Phone}
	rows, err := s.db.Query(r.Context(), `WITH rows AS (`+checkinRowsSQL+`)
		SELECT id, national_id, name, sex, age, age_group, phone, county, constituency, ward, in_region,
		       home_county, home_location, checked_in_at, by_name, by_id, group_id, group_name, selected,
		       station_code, station
		FROM rows
		WHERE ($6::text IS NULL OR name ILIKE $6 OR national_id LIKE $6
		       OR ($7::text IS NOT NULL AND regexp_replace(COALESCE(phone,''), '[^0-9]', '', 'g') LIKE $7))
		  AND ($9::text IS NULL OR sex = $9) AND ($10::text IS NULL OR age_group = $10)
		  AND ($11::text IS NULL OR county = $11) AND ($12::text IS NULL OR constituency = $12)
		  AND ($13::text IS NULL OR ward = $13) AND ($14::boolean IS NULL OR in_region = $14)
		  AND ($15::text IS NULL OR home_county = $15) AND ($16::text IS NULL OR by_id = $16)
		  AND ($17::text IS NULL OR station_code = $17)
		  AND ($18::text IS NULL OR tribe = $18)
		  AND ($19::text IS NULL OR has_phone = ($19 = 'with'))
		ORDER BY `+order+` `+dir+` NULLS LAST, checked_in_at DESC, id DESC LIMIT $8`, args...)
	if err != nil {
		if isInvalidUUID(err) {
			writeErr(w, http.StatusBadRequest, "invalid event_id")
			return
		}
		s.internal(w, r, err)
		return
	}
	out, err := collect(rows, func(row pgx.Row) (personRecord, error) {
		var pr personRecord
		var inRegion bool
		err := row.Scan(&pr.ID, &pr.NationalID, &pr.Name, &pr.Sex, &pr.Age, &pr.AgeGroup, &pr.Phone, &pr.County,
			&pr.Constituency, &pr.Ward, &inRegion, &pr.HomeCounty, &pr.HomeLocation, &pr.At, &pr.By, &pr.ByID,
			&pr.GroupID, &pr.GroupName, &pr.SelectedParticipant, &pr.StationCode, &pr.Station)
		pr.InRegion = &inRegion
		return pr, err
	})
	if err != nil {
		s.internal(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, out)
}

type checkinFacet struct {
	Value string `json:"value"`
	Label string `json:"label,omitempty"`
	Count int64  `json:"count"`
}

// checkinFacets lists the values each list filter can take, with counts, for
// the caller's check-ins in the chosen event and participant selection.
func (s *Server) checkinFacets(w http.ResponseWriter, r *http.Request, p *Principal) {
	if !requireOrg(w, p) {
		return
	}
	event, selected, ok := checkinScope(w, r.URL.Query())
	if !ok {
		return
	}
	rows, err := s.db.Query(r.Context(), `WITH rows AS (`+checkinRowsSQL+`)
		SELECT 'sex', sex, '', count(*) FROM rows WHERE sex <> '' GROUP BY 2
		UNION ALL SELECT 'age_group', age_group, '', count(*) FROM rows GROUP BY 2
		UNION ALL SELECT 'county', county, '', count(*) FROM rows WHERE county <> '' GROUP BY 2
		UNION ALL SELECT 'constituency', constituency, '', count(*) FROM rows WHERE constituency <> '' GROUP BY 2
		UNION ALL SELECT 'ward', ward, '', count(*) FROM rows WHERE ward <> '' GROUP BY 2
		UNION ALL SELECT 'region', CASE WHEN in_region THEN 'in' ELSE 'out' END, '', count(*) FROM rows GROUP BY 2
		UNION ALL SELECT 'home_county', home_county, '', count(*) FROM rows WHERE COALESCE(home_county,'') <> '' GROUP BY 2
		UNION ALL SELECT 'by', by_id, min(by_name), count(*) FROM rows GROUP BY 2
		UNION ALL SELECT 'station', station_code, min(station), count(*) FROM rows WHERE station_code <> '' GROUP BY 2
		UNION ALL SELECT 'phone', CASE WHEN has_phone THEN 'with' ELSE 'without' END, '', count(*) FROM rows GROUP BY 2
		UNION ALL SELECT 'tribe', tribe, '', count(*) FROM rows WHERE $6 AND COALESCE(tribe, '') <> '' GROUP BY 2
		ORDER BY 1, 2`, p.OrgID, p.SeesAll(), p.UserID, event, selected, tribeOn())
	if err != nil {
		if isInvalidUUID(err) {
			writeErr(w, http.StatusBadRequest, "invalid event_id")
			return
		}
		s.internal(w, r, err)
		return
	}
	out := map[string][]checkinFacet{"sex": {}, "age_group": {}, "county": {}, "constituency": {}, "ward": {},
		"region": {}, "home_county": {}, "by": {}, "station": {}, "phone": {}}
	if tribeOn() {
		out["tribe"] = []checkinFacet{}
	}
	if _, err := collect(rows, func(row pgx.Row) (struct{}, error) {
		var key string
		var f checkinFacet
		if err := row.Scan(&key, &f.Value, &f.Label, &f.Count); err != nil {
			return struct{}{}, err
		}
		out[key] = append(out[key], f)
		return struct{}{}, nil
	}); err != nil {
		s.internal(w, r, err)
		return
	}
	if !p.SeesAll() {
		delete(out, "by") // a member sees only their own check-ins
	}
	writeJSON(w, http.StatusOK, out)
}

func phoneSearch(s string) *string {
	var digits strings.Builder
	for _, ch := range s {
		switch {
		case ch >= '0' && ch <= '9':
			digits.WriteRune(ch)
		case strings.ContainsRune("+ -().", ch):
		default:
			return nil
		}
	}
	number := digits.String()
	if len(number) == 12 && strings.HasPrefix(number, "254") {
		number = number[3:]
	}
	if len(number) == 10 && strings.HasPrefix(number, "0") {
		number = number[1:]
	}
	return likePattern(number)
}

func nilIfEmpty(s string) *string {
	if s = strings.TrimSpace(s); s == "" {
		return nil
	}
	return &s
}

func likePattern(s string) *string {
	if s = strings.TrimSpace(s); s == "" {
		return nil
	}
	s = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(s)
	s = "%" + s + "%"
	return &s
}

func limitParam(s string) int {
	n, err := strconv.Atoi(s)
	if err != nil || n <= 0 || n > 500 {
		return 200
	}
	return n
}

func isInvalidUUID(err error) bool {
	var pg *pgconn.PgError
	return errors.As(err, &pg) && pg.Code == "22P02"
}
