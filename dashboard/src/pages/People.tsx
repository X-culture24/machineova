import SearchInput from "../components/SearchInput";
import ParticipantTypeFilter from "../components/ParticipantFilter";
import { useSearchParams } from "react-router-dom";
import { useState } from "react";
import { isManager, newestEvent, useAuth } from "../auth";
import AttendanceExport from "../components/AttendanceExport";
import { api, type ParticipantFilter, type PersonRecord } from "../api";
import { Card, Empty, ErrorNote, Loading, PageHeader, RegionBadge } from "../components/ui";
import { area, dateTime, initials } from "../format";
import { useAsync, useDebounced } from "../useAsync";
import { useTerms } from "../terms";
import { maskId } from "../mask";
import { compareCells } from "../components/TableTools";
import { CheckinFilterBar, sexLabel, type MemberFilters } from "../components/CheckinFilters";

type Tab = "checkins" | "mobilized";
type Filters = MemberFilters;
type Sort = { sort: string; dir: "asc" | "desc" };
const noFilters: Filters = {};
const newest: Sort = { sort: "at", dir: "desc" };

function downloadCsv(rows: PersonRecord[], tab: Tab) {
  const header = ["name", "national_id", "sex", "phone", "county", "constituency", "ward", tab === "checkins" ? "event" : "drive", "by", "at"];
  const esc = (value: unknown) => {
    const text = String(value ?? "");
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
  };
  const lines = rows.map((r) => [r.name, maskId(r.national_id), r.sex, r.phone, r.county, r.constituency, r.ward, r.group_name, r.by, r.at].map(esc).join(","));
  const blob = new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${tab}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function PeoplePage() {
  const t = useTerms();
  const { me } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab: Tab = !t.chiefs && params.get("tab") === "mobilized" ? "mobilized" : "checkins";
  const setTab = (selected: Tab) => setParams(selected === "mobilized" ? { tab: selected } : {});
  // null until chosen: check-ins open on the most recently created event.
  const [picked, setGroup] = useState<string | null>(null);
  const [participants, setParticipants] = useState<ParticipantFilter>("");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState<Filters>(noFilters);
  const [sort, setSort] = useState<Sort>(newest);
  const dq = useDebounced(q);
  const events = useAsync(() => api.events(), []);
  const drives = useAsync(() => api.drives(), []);
  const group = picked ?? (tab === "checkins" ? newestEvent(events.data?.items ?? [])?.id ?? "" : "");
  // Wait for the event list so the first load is the newest event, not every check-in.
  const waiting = tab === "checkins" && picked === null && !events.data && !events.error;
  const pending = new Promise<never>(() => {});
  const facets = useAsync(
    () => (waiting ? pending : tab === "checkins" ? api.checkinFacets({ event_id: group || undefined, participants }) : Promise.resolve(null)),
    [tab, group, participants, waiting],
  );
  const list = useAsync(
    () => (waiting ? pending : tab === "checkins"
      ? api.checkins({ event_id: group || undefined, q: dq, participants, ...filters, ...sort })
      : api.mobilizations({ drive_id: group || undefined, q: dq })),
    [tab, group, dq, participants, JSON.stringify(filters), sort.sort, sort.dir, waiting],
  );
  // Mobilized lists arrive whole and sort here; check-ins sort in the API.
  const rows = tab === "checkins" || !list.data ? list.data : [...list.data].sort((a, b) => {
    const pick = (p: PersonRecord) => (sort.sort === "name" ? p.name : sort.sort === "ward" ? area(p.constituency, p.ward)
      : sort.sort === "event" ? p.group_name : sort.sort === "by" ? p.by : p.at);
    const c = compareCells(pick(a), pick(b));
    return sort.dir === "asc" ? c : -c;
  });
  // Click a heading to sort by it; click again to reverse.
  const sortBy = (key: string) => setSort((s) => (s.sort === key ? { sort: key, dir: s.dir === "asc" ? "desc" : "asc" } : { sort: key, dir: key === "at" ? "desc" : "asc" }));
  const th = (label: string, key: string) => (
    <th aria-sort={sort.sort === key ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="th-sort" onClick={() => sortBy(key)}>
        {label}{sort.sort === key ? (sort.dir === "asc" ? " ▲" : " ▼") : ""}
      </button>
    </th>
  );
  const f = facets.data;
  const groups = tab === "checkins" ? events.data?.items ?? [] : drives.data?.items ?? [];

  return (
    <>
      <PageHeader
        title="People reached"
        subtitle={t.peopleSubtitle}
        actions={tab === "checkins" && isManager(me)
          ? <AttendanceExport key={group} eventId={group || undefined} eventName={groups.find((g) => g.id === group)?.name} query={q} participants={participants} filters={{ ...filters, ...sort }} />
          : !list.loading && q === dq && list.data && list.data.length > 0 && <button type="button" className="btn secondary" onClick={() => downloadCsv(list.data!, tab)}>Export CSV</button>}
      />
      <div className="toolbar">
        <div className="tabs" role="tablist">
          <button className={tab === "checkins" ? "on" : ""} onClick={() => { setTab("checkins"); setGroup(null); setFilters(noFilters); setSort(newest); }}>{t.checkins}</button>
          {!t.chiefs && <button className={tab === "mobilized" ? "on" : ""} onClick={() => { setTab("mobilized"); setGroup(null); setFilters(noFilters); setSort(newest); }}>{t.mobilized}</button>}
        </div>
        <select className="input" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="">{tab === "checkins" ? `All ${t.events.toLowerCase()}` : t.chiefs ? "All counties" : "All drives"}</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
        <SearchInput label={tab === "checkins" ? "Search name, ID or phone" : "Search name or ID number"} value={q} onChange={setQ} />
        {tab === "checkins" && <ParticipantTypeFilter value={participants} onChange={setParticipants} />}
      </div>
      {tab === "checkins" && (
        <CheckinFilterBar facets={f} value={filters} onChange={setFilters}
          keys={["sex", "age_group", "tribe", "phone", "county", "constituency", "ward", "region", "home_county", "station", "by"]}>
          {sort.sort !== newest.sort || sort.dir !== newest.dir ? <button type="button" className="btn ghost" onClick={() => setSort(newest)}>Newest first</button> : null}
          {list.data && <small className="muted" style={{ alignSelf: "center" }}>{list.data.length.toLocaleString()} shown{list.data.length >= 200 ? " (first 200; narrow the filters or export)" : ""}</small>}
        </CheckinFilterBar>
      )}
      <ErrorNote error={list.error} />
      <Card>
        {!rows ? <Loading /> : rows.length === 0 ? <Empty>No one matches.</Empty> : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>{th("Name", "name")}{t.chiefs && (tab === "checkins" ? th("Phone", "phone") : <th>Phone</th>)}{tab === "checkins" && <>{th("Sex", "sex")}{th("Age", "age")}</>}{tab === "checkins" && <th>Participant type</th>}{tab === "checkins" && th("County", "county")}{th("Location", "ward")}{tab === "checkins" && th("Polling station", "station")}{th(tab === "checkins" ? t.event : t.drive, "event")}{th("By", "by")}{th("Time", "at")}{tab === "checkins" && th("Region", "region")}</tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="person">
                        <span className={`avatar ${tab === "mobilized" ? "amber" : ""}`}>{initials(p.name)}</span>
                        <div><div style={{ fontWeight: 600 }}>{p.name || "Name not on record"}</div><small className="muted">ID {maskId(p.national_id)}</small></div>
                      </div>
                    </td>
                    {t.chiefs && <td>{p.phone ?? "—"}</td>}
                    {tab === "checkins" && <><td>{p.sex ? sexLabel(p.sex) : "—"}</td><td>{p.age ?? "—"}{p.age_group && p.age_group !== "Unknown" ? <small className="muted"> · {p.age_group}</small> : null}</td></>}
                    {tab === "checkins" && <td>{p.selected_participant ? "Selected" : "General"}</td>}
                    {tab === "checkins" && <td>{p.county || "—"}</td>}
                    <td>{area(p.constituency, p.ward)}</td>
                    {tab === "checkins" && <td>{p.station || "—"}</td>}
                    <td>{p.group_name}</td>
                    <td>{p.by}</td>
                    <td>{dateTime(p.at)}</td>
                    {tab === "checkins" && <td><RegionBadge inRegion={p.in_region ?? true} /></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
