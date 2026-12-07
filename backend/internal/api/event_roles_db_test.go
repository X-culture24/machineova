package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/machinenova/checkin/backend/internal/db"
)

// Event manager and check-in-only roles. CHECKIN_TEST_DSN=postgres://…/checkin_test
func TestEventRolesDB(t *testing.T) {
	dsn := os.Getenv("CHECKIN_TEST_DSN")
	if dsn == "" {
		t.Skip("CHECKIN_TEST_DSN not set")
	}
	ctx := context.Background()
	pool, err := db.Connect(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	if err := db.Migrate(ctx, pool); err != nil {
		t.Fatal(err)
	}
	var org, owner, em, checker, closedEvent string
	pool.Exec(ctx, `DELETE FROM organizations WHERE slug = 'roles-test'`)
	if err := pool.QueryRow(ctx, `INSERT INTO organizations (name, slug) VALUES ('Roles test', 'roles-test') RETURNING id`).Scan(&org); err != nil {
		t.Fatal(err)
	}
	pool.QueryRow(ctx, `INSERT INTO users (org_id, email, name, password_hash, role) VALUES ($1, 'o@roles.test', 'Owner', 'x', 'owner') RETURNING id`, org).Scan(&owner)
	s := &Server{db: pool}
	boss := &Principal{UserID: owner, OrgID: org, Role: "owner", ModEvents: true}
	// The owner adds an event manager and a check-in-only member.
	add := func(email, role string) (string, member) {
		w := httptest.NewRecorder()
		b, _ := json.Marshal(map[string]any{"name": role, "email": email, "role": role, "password": "longenough1"})
		s.createMember(w, httptest.NewRequest("POST", "/api/team", bytes.NewReader(b)), boss)
		if w.Code != 201 {
			t.Fatalf("add %s: %d %s", role, w.Code, w.Body)
		}
		var m member
		json.Unmarshal(w.Body.Bytes(), &m)
		return m.ID, m
	}
	em, emRow := add("em@roles.test", "event_manager")
	checker, chRow := add("ch@roles.test", "checker")
	if !emRow.ModEvents || emRow.ModMobilization || !chRow.ModEvents || chRow.ModMobilization {
		t.Fatalf("event teams get events only: %+v %+v", emRow, chRow)
	}
	manager := &Principal{UserID: em, OrgID: org, Role: "event_manager", ModEvents: true}
	check := &Principal{UserID: checker, OrgID: org, Role: "checker", ModEvents: true}

	// The event manager creates an event, gives the check-in team access, and closes another.
	w := httptest.NewRecorder()
	s.createEvent(w, httptest.NewRequest("POST", "/api/events", bytes.NewReader([]byte(`{"name":"Rally","starts_at":"2026-12-07T09:00:00+03:00"}`))), manager)
	if w.Code != 201 {
		t.Fatalf("event manager creates an event: %d %s", w.Code, w.Body)
	}
	var ev struct {
		ID string `json:"id"`
	}
	json.Unmarshal(w.Body.Bytes(), &ev)
	w = httptest.NewRecorder()
	r := httptest.NewRequest("PUT", "/api/events/"+ev.ID+"/assignments", bytes.NewReader([]byte(`{"user_ids":["`+checker+`"]}`)))
	r.SetPathValue("id", ev.ID)
	s.setEventAssignments(w, r, manager)
	if w.Code != 200 && w.Code != 204 {
		t.Fatalf("event manager assigns: %d %s", w.Code, w.Body)
	}
	pool.QueryRow(ctx, `INSERT INTO events (org_id, name, starts_at) VALUES ($1, 'Old', now()) RETURNING id`, org).Scan(&closedEvent)
	pool.Exec(ctx, `INSERT INTO event_assignments (event_id, user_id) VALUES ($1, $2)`, closedEvent, checker)
	w = httptest.NewRecorder()
	r = httptest.NewRequest("PATCH", "/api/events/"+closedEvent, bytes.NewReader([]byte(`{"active":false}`)))
	r.SetPathValue("id", closedEvent)
	s.updateEvent(w, r, manager)
	if w.Code != 200 {
		t.Fatalf("event manager closes an event: %d %s", w.Code, w.Body)
	}

	// The check-in team can't create events, and sees only the open event it was given.
	w = httptest.NewRecorder()
	s.createEvent(w, httptest.NewRequest("POST", "/api/events", bytes.NewReader([]byte(`{"name":"X","starts_at":"2026-12-07T09:00:00+03:00"}`))), check)
	if w.Code != 403 {
		t.Fatalf("checker creates an event: %d", w.Code)
	}
	w = httptest.NewRecorder()
	s.listEvents(w, httptest.NewRequest("GET", "/api/events", nil), check)
	var listed struct {
		Items []struct {
			ID string `json:"id"`
		} `json:"items"`
	}
	json.Unmarshal(w.Body.Bytes(), &listed)
	if w.Code != 200 || len(listed.Items) != 1 || listed.Items[0].ID != ev.ID {
		t.Fatalf("checker events: %d %s", w.Code, w.Body)
	}

	// No history for the check-in team; the event manager has it; neither manages the team.
	for _, tc := range []struct {
		p    *Principal
		want int
	}{{check, 403}, {manager, 200}, {boss, 200}} {
		w = httptest.NewRecorder()
		history(s.checkinInsights)(w, httptest.NewRequest("GET", "/api/insights/checkins?event_id="+ev.ID, nil), tc.p)
		if w.Code != tc.want {
			t.Fatalf("%s check-in insights: %d %s", tc.p.Role, w.Code, w.Body)
		}
	}
	// The check-in team sees the people it checked in, and only those.
	if _, err := pool.Exec(ctx, `INSERT INTO checkins (org_id, event_id, national_id, name, sex, dob, phone, county, constituency, ward, in_region, checked_in_by) VALUES ($1,$2,'501','Mine','F','1990-01-01','0712345678','Nandi','Emgwen','Kapsabet',true,$3), ($1,$2,'502','Theirs','M','1990-01-01','0712345679','Nandi','Emgwen','Kapsabet',true,$4)`, org, ev.ID, checker, owner); err != nil {
		t.Fatal(err)
	}
	w = httptest.NewRecorder()
	s.listCheckins(w, httptest.NewRequest("GET", "/api/checkins?event_id="+ev.ID, nil), check)
	var seen []personRecord
	json.Unmarshal(w.Body.Bytes(), &seen)
	if w.Code != 200 || len(seen) != 1 || seen[0].Name != "Mine" {
		t.Fatalf("checker sees the people it checked in: %d %s", w.Code, w.Body)
	}
	w = httptest.NewRecorder()
	b, _ := json.Marshal(map[string]any{"name": "x", "email": "x@roles.test", "role": "member"})
	s.createMember(w, httptest.NewRequest("POST", "/api/team", bytes.NewReader(b)), manager)
	if w.Code != 403 {
		t.Fatalf("event manager adds team members: %d", w.Code)
	}
	w = httptest.NewRecorder()
	s.home(w, httptest.NewRequest("GET", "/api/home", nil), check)
	var home struct {
		Feed []any `json:"feed"`
	}
	json.Unmarshal(w.Body.Bytes(), &home)
	if w.Code != 200 || len(home.Feed) != 0 {
		t.Fatalf("checker home shows no records: %d %s", w.Code, w.Body)
	}
}
