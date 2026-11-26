package api

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5"
)

// Tribe is sensitive personal data (Kenya Data Protection Act, s.2). Checkin
// holds it only while CHECKIN_TRIBE=on: SyncTribes copies it for checked-in
// members from the SDICS ID records, and it is used for filters and counts
// only, never returned per person or exported. With the switch off it is
// cleared and the tribe filter is refused.

func tribeOn() bool { return strings.EqualFold(strings.TrimSpace(os.Getenv("CHECKIN_TRIBE")), "on") }

const tribeOffMessage = "Tribe is switched off for check-ins."

const tribeBatch = 1000

// SyncTribes fills the tribe of check-ins that don't have it yet, a batch at
// a time, and returns how many check-ins it settled. With the switch off it
// clears any tribe held instead.
func (s *Server) SyncTribes(ctx context.Context) (int, error) {
	if !tribeOn() {
		tag, err := s.db.Exec(ctx, `UPDATE checkins SET tribe = NULL WHERE tribe IS NOT NULL`)
		return int(tag.RowsAffected()), err
	}
	if s.sdics == nil {
		return 0, nil
	}
	rows, err := s.db.Query(ctx, `SELECT DISTINCT national_id FROM checkins WHERE tribe IS NULL LIMIT $1`, tribeBatch)
	if err != nil {
		return 0, err
	}
	ids, err := collect(rows, scanString)
	if err != nil || len(ids) == 0 {
		return 0, err
	}
	// Each ID may be stored in SDICS under any of its spellings (leading zeros).
	byKey := map[string][]string{}
	var keys []string
	for _, id := range ids {
		for _, k := range sdicsKeys(id) {
			if byKey[k] == nil {
				keys = append(keys, k)
			}
			byKey[k] = append(byKey[k], id)
		}
	}
	found, err := s.sdics.Query(ctx, `SELECT national_id, COALESCE(tribe, '') FROM core_citizen WHERE national_id = ANY($1)`, keys)
	if err != nil {
		return 0, err
	}
	tribes := map[string]string{}
	for found.Next() {
		var key, tribe string
		if err := found.Scan(&key, &tribe); err != nil {
			found.Close()
			return 0, err
		}
		tribe = strings.ToUpper(strings.Join(strings.Fields(tribe), " "))
		for _, id := range byKey[key] {
			if tribes[id] == "" {
				tribes[id] = tribe
			}
		}
	}
	found.Close()
	if err := found.Err(); err != nil {
		return 0, err
	}
	values := make([]string, len(ids))
	for i, id := range ids {
		values[i] = tribes[id] // '' = looked up, not on record
	}
	tag, err := s.db.Exec(ctx, `UPDATE checkins c SET tribe = x.tribe
		FROM unnest($1::text[], $2::text[]) AS x(id, tribe)
		WHERE c.national_id = x.id AND c.tribe IS NULL`, ids, values)
	return int(tag.RowsAffected()), err
}

func scanString(row pgx.Row) (string, error) {
	var v string
	err := row.Scan(&v)
	return v, err
}

// memberFilter narrows check-ins by the member's demographics: sex, age
// group, tribe (only with the switch on) and whether a phone was recorded.
type memberFilter struct {
	Sex, AgeGroup, Tribe, Phone *string
}

var errTribeOff = errors.New(tribeOffMessage)

func readMemberFilter(q url.Values) (memberFilter, error) {
	f := memberFilter{Sex: nilIfEmpty(q.Get("sex")), AgeGroup: nilIfEmpty(q.Get("age_group")),
		Tribe: nilIfEmpty(q.Get("tribe")), Phone: nilIfEmpty(q.Get("phone"))}
	if f.Tribe != nil && !tribeOn() {
		return f, errTribeOff
	}
	if f.Phone != nil && *f.Phone != "with" && *f.Phone != "without" {
		return f, errors.New("invalid phone filter")
	}
	return f, nil
}

// writeFilterErr answers a bad member filter: 400, and true when there was one.
func writeFilterErr(w http.ResponseWriter, err error) bool {
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return true
	}
	return false
}

// sql returns the conditions on check-ins aliased c, with its four
// parameters numbered from n.
func (f memberFilter) sql(n int) (string, []any) {
	p := func(i int) string { return "$" + strconv.Itoa(n+i) }
	return ` AND (` + p(0) + `::text IS NULL OR COALESCE(c.sex, '') = ` + p(0) + `)
		AND (` + p(1) + `::text IS NULL OR (` + checkinAgeGroupSQL + `) = ` + p(1) + `)
		AND (` + p(2) + `::text IS NULL OR c.tribe = ` + p(2) + `)
		AND (` + p(3) + `::text IS NULL OR (COALESCE(c.phone, '') <> '') = (` + p(3) + ` = 'with'))`,
		[]any{f.Sex, f.AgeGroup, f.Tribe, f.Phone}
}
