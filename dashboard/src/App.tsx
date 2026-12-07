import { useEffect } from "react";
import { Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import type { Me } from "./api";
import { isManager, seesHistory, useAuth } from "./auth";
import { Loading } from "./components/ui";
import Protect from "./components/Protect";
import { initials } from "./format";
import Login from "./pages/Login";
import DashboardPage from "./pages/Dashboard";
import EventReportPage from "./pages/EventReport";
import EventsPage from "./pages/Events";
import EventDetail from "./pages/EventDetail";
import CheckinDesk from "./pages/CheckinDesk";
import MobilizationPage from "./pages/Mobilization";
import DriveDetail from "./pages/DriveDetail";
import PeoplePage from "./pages/People";
import TeamPage from "./pages/Team";
import AccountPage from "./pages/Account";
import ActivityPage from "./pages/Activity";
import RegistrationPage from "./pages/Registration";
import FieldAppPage from "./pages/FieldApp";
import IssuesPage from "./pages/Issues";
import { ForgotPage, SetPasswordPage } from "./pages/AuthLinks";
import PlatformOrgs, { EmailTemplates, NewOrgWizard, PlatformOrgDetail } from "./pages/PlatformOrgs";
import PlatformStations from "./pages/PlatformStations";
import { opsRoles, roleLabel } from "./ops/api";
import OpsOverview from "./ops/Overview";
import ElectionPage, { NewElectionWizard } from "./ops/Election";
import { PositionsPage, RegistryPage } from "./ops/Setup";
import OpsPeople from "./ops/People";
import StationsPage from "./ops/Stations";
import { ReplayPage, ResultsPage, TurnoutPage } from "./ops/Monitor";
import { useTerms } from "./terms";
import { applyBrand, sdicsHost } from "./brand";
import SdicsShell, { type SdTab } from "./components/SdicsShell";
import BrandMark from "./components/BrandMark";
import { ReportsPage, SettingsPage } from "./ops/Workspace";

const checkinRoles = new Set(["owner", "admin", "event_manager", "member", "checker", "viewer"]);
const hasCheckin = (me: Me) => !!me.organization && checkinRoles.has(me.role);
const hasOps = (me: Me) => !!me.organization && opsRoles.has(me.role);
const canSetup = (me: Me) => me.role === "owner" || me.role === "admin" || me.role === "executive";

export default function App() {
  const { me, loading } = useAuth();

  // SDICS look on *.sdics.tech and for the SDICS chiefs training; otherwise white-label: the
  // org's accent colour drives every accent token.
  const sdics = sdicsHost() || me?.organization?.vocabulary === "sdics_chiefs";
  useEffect(() => {
    applyBrand(sdics);
    const accent = me?.organization?.accent_color;
    if (accent && !sdics) document.documentElement.style.setProperty("--teal", accent);
    else document.documentElement.style.removeProperty("--teal");
  }, [sdics, me?.organization?.accent_color]);

  if (loading) return <Loading />;
  if (!me) {
    return (
      <Routes>
        <Route path="forgot" element={<ForgotPage />} />
        <Route path="reset" element={<SetPasswordPage mode="reset" />} />
        <Route path="accept" element={<SetPasswordPage mode="accept" />} />
        <Route path="*" element={<Login />} />
      </Routes>
    );
  }
  const home = hasCheckin(me) ? (seesHistory(me) ? "/" : "/checkin") : hasOps(me) ? "/ops" : "/platform";
  return (
    <Routes>
      <Route element={<Shell />}>
        {hasCheckin(me) && !seesHistory(me) && (
          // Check-in only: the check-in desk, the events open to them and the people they checked in.
          <>
            <Route index element={<Navigate to="/checkin" replace />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="checkin" element={<CheckinDesk />} />
            <Route path="people" element={<PeoplePage />} />
          </>
        )}
        {hasCheckin(me) && seesHistory(me) && (
          <>
            <Route index element={me.organization?.vocabulary === "sdics_chiefs" ? <EventReportPage /> : <DashboardPage />} />
            <Route path="events" element={<EventsPage />} />
            <Route path="events/:id" element={<EventDetail />} />
            <Route path="checkin" element={<CheckinDesk />} />
            <Route path="mobilization" element={<MobilizationPage />} />
            <Route path="mobilization/:id" element={<DriveDetail />} />
            <Route path="people" element={<PeoplePage />} />
            <Route path="registration" element={<RegistrationPage />} />
            <Route path="team" element={<TeamPage />} />
          </>
        )}
        {hasOps(me) && (
          <>
            <Route path="ops" element={<OpsOverview />} />
            {canSetup(me) && (
              <>
                <Route path="ops/election" element={<ElectionPage />} />
                <Route path="ops/election/new" element={<NewElectionWizard />} />
                <Route path="ops/positions" element={<PositionsPage />} />
                <Route path="ops/registry" element={<RegistryPage />} />
              </>
            )}
            <Route path="ops/replay/:id" element={<ReplayPage />} />
            <Route path="ops/people" element={<OpsPeople />} />
            <Route path="ops/stations" element={<StationsPage />} />
            <Route path="ops/turnout" element={<TurnoutPage />} />
            <Route path="ops/results" element={<ResultsPage />} />
            <Route path="ops/reports" element={<ReportsPage />} />
            <Route path="ops/settings" element={<SettingsPage />} />
          </>
        )}
        {me.platform_admin && (
          <>
            <Route path="platform" element={<PlatformOrgs />} />
            <Route path="platform/new" element={<NewOrgWizard />} />
            <Route path="platform/orgs/:id" element={<PlatformOrgDetail />} />
            <Route path="platform/templates" element={<EmailTemplates />} />
            <Route path="platform/stations" element={<PlatformStations />} />
          </>
        )}
        <Route path="account" element={<AccountPage />} />
        {me.organization && <Route path="app" element={<FieldAppPage />} />}
        {me.organization && <Route path="issues" element={<IssuesPage />} />}
        {(isManager(me) || me.platform_admin) && <Route path="activity" element={<ActivityPage />} />}
        <Route path="*" element={<Navigate to={home} replace />} />
      </Route>
    </Routes>
  );
}

/** Phone reflow: the sidebar's main destinations become a bottom tab bar. */
function TabBar({ inOps, me }: { inOps: boolean; me: Me }) {
  const t = useTerms();
  const tabs: [string, string, string][] = !me.organization
    ? [["/platform", "Overview", "⌂"], ["/platform/new", "New org", "+"], ["/platform/stations", "Stations", "⚑"], ["/platform/templates", "Emails", "✉"], ["/account", "Account", "☺"]]
    : inOps
      ? [["/ops", "Home", "⌂"], ["/ops/stations", "Stations", "⚑"], ...(me.role !== "agent" ? [["/ops/people", "Agents", "☺"] as [string, string, string]] : []),
         ["/ops/turnout", "Turnout", "↗"], ["/account", "Account", "⚙"]]
      : !seesHistory(me)
        ? [["/checkin", "Check in", "✓"], ["/people", "Checked in", "☰"], ["/events", t.events, "▦"], ["/account", "Account", "⚙"]]
      : [...(!t.chiefs ? [["/", "Home", "◧"] as [string, string, string]] : []), ["/events", t.events, "▦"], ...(me.module_mobilization ? [["/mobilization", t.mobilizationTab, "➚"] as [string, string, string]] : []), ["/people", "People", "☰"], ["/account", "Account", "⚙"], ...(t.chiefs ? [["/", "Event report", "◧"] as [string, string, string]] : [])];
  return (
    <nav className="tabbar" aria-label="Sections">
      {tabs.map(([to, label, icon]) => (
        <NavLink key={to} to={to} end={to === "/" || to === "/ops" || to === "/platform"} className={({ isActive }) => (isActive ? "on" : "")}>
          <span aria-hidden>{icon}</span>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}

function Shell() {
  const { me, signOut } = useAuth();
  const t = useTerms();
  const loc = useLocation();
  const nav = useNavigate();
  if (!me) return null;
  const history = seesHistory(me);
  const inOps = loc.pathname.startsWith("/ops") || (!hasCheckin(me) && hasOps(me) && !loc.pathname.startsWith("/platform"));
  // SDICS chiefs training is check-in only: no Election Ops workspace or register analysis.
  const both = hasCheckin(me) && hasOps(me) && !t.chiefs;
  const link = (to: string, label: string, icon: string, end = false) => (
    <NavLink to={to} end={end} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>
      <span aria-hidden className="nav-icon">{icon}</span>
      {label}
    </NavLink>
  );
  const section = (label: string) => <div className="nav-section">{label}</div>;
  const inactive = me.organization && !me.organization.active && (
    <div className="alert red">This organization is inactive. Field actions are disabled — contact the platform administrator.</div>
  );

  // The SDICS look: the other SDICS dashboards' header and tabs instead of the sidebar.
  if ((sdicsHost() || t.chiefs) && me.organization && !inOps && hasCheckin(me)) {
    const tabs: SdTab[] = [
      ...(!t.chiefs && history ? [{ to: "/", label: "Dashboard", icon: "chart" as const, end: true }] : []),
      ...(me.module_events ? [{ to: "/events", label: t.events, icon: "calendar" as const }] : []),
      ...(me.module_events && me.role !== "viewer" ? [{ to: "/checkin", label: t.checkin, icon: "check" as const }] : []),
      { to: "/issues", label: "Problems reported", icon: "alert" },
      ...(me.module_mobilization && history ? [{ to: "/mobilization", label: t.mobilization, icon: "megaphone" as const }] : []),
      { to: "/people", label: history ? "People reached" : "People checked in", icon: "people" },
      ...(!t.chiefs && history ? [{ to: "/registration", label: "Registration analysis", icon: "ballot" as const }] : []),
      ...(isManager(me) ? [{ to: "/team", label: "Team", icon: "shield" as const }] : []),
      { to: "/app", label: "Field app", icon: "id" },
      ...(isManager(me) ? [{ to: "/activity", label: "Activity log", icon: "clock" as const }] : []),
      ...(t.chiefs && history ? [{ to: "/", label: "Event report", icon: "chart" as const, end: true }] : []),
    ];
    return (
      <div className="sd-root">
        <Protect who={me.email} />
        <SdicsShell me={me} tabs={tabs} onSignOut={signOut}
          roleText={`${roleLabel[me.role] ?? me.role} · ${me.scope_label}`}>
          {inactive}
          <Outlet />
        </SdicsShell>
      </div>
    );
  }

  return (
    <div className="shell">
      <Protect who={me.email} />
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <BrandMark text={me.organization ? initials(me.organization.name) : "M"} />
          <span>
            {me.organization?.name ?? "MachineNova"}
            <small className="brand-sub">{me.organization ? me.scope_label + (me.organization.boundary.county ? " · bounded" : "") : "Platform console"}</small>
          </span>
        </div>
        {both && (
          <div className="workspace-switch" role="tablist" aria-label="Workspace">
            <button className={!inOps ? "on" : ""} onClick={() => nav("/")}>Checkin</button>
            <button className={inOps ? "on" : ""} onClick={() => nav("/ops")}>Election Ops</button>
          </div>
        )}
        {me.organization && !inOps && hasCheckin(me) && (
          <>
            {!t.chiefs && history && link("/", "Dashboard", "◧", true)}
            {section("Operate")}
            {me.module_events && link("/events", t.events, "▦")}
            {me.module_events && me.role !== "viewer" && link("/checkin", t.checkin, "✓")}
            {link("/issues", "Problems reported", "!")}
            {me.module_mobilization && history && link("/mobilization", t.mobilization, "➚")}
            {section("People")}
            {link("/people", history ? "People reached" : "People checked in", "☰")}
            {!t.chiefs && history && link("/registration", "Registration analysis", "◔")}
            {isManager(me) && link("/team", "Team", "☺")}
            {section("Workspace")}
            {link("/app", "Field app", "▯")}
            {isManager(me) && link("/activity", "Activity log", "≣")}
            {t.chiefs && history && link("/", "Event report", "◧", true)}
          </>
        )}
        {me.organization && inOps && hasOps(me) && (
          <>
            {link("/ops", "Overview", "⌂", true)}
            {canSetup(me) && (
              <>
                {section("Set up")}
                {link("/ops/election", "Election", "▣")}
                {link("/ops/positions", "Positions & candidates", "☷")}
                {link("/ops/registry", "Registry", "▤")}
              </>
            )}
            {me.role !== "agent" && (<>{section("People")}{link("/ops/people", "Directory", "☺")}</>)}
            {section("Operate")}
            {link("/ops/stations", "Polling stations", "⚑")}
            {section("Monitor")}
            {link("/ops/turnout", "Voter turnout", "↗")}
            {link("/ops/results", "Results", "▥")}
            {me.role !== "agent" && (
              <>
                {section("Workspace")}
                {link("/ops/reports", "Reports", "⎙")}
                {link("/app", "Field app", "▯")}
                {isManager(me) && link("/activity", "Activity log", "≣")}
                {me.role === "owner" && link("/ops/settings", "Settings", "⚙")}
              </>
            )}
          </>
        )}
        {me.platform_admin && (
          <>
            {section("Platform")}
            {link("/platform", "Platform overview", "⌂", true)}
            {link("/platform/new", "New organization", "+")}
            {link("/platform/stations", "Polling stations", "⚑")}
            {link("/platform/templates", "Email templates", "✉")}
            {link("/activity", "Activity log", "≣")}
          </>
        )}
        <div className="sidebar-foot">
          <div className="row gap">
            <span className="avatar">{initials(me.name)}</span>
            <div>
              <div className="who">{me.name}</div>
              <small>{me.platform_admin && !me.organization ? "Platform admin" : `${roleLabel[me.role] ?? me.role}${me.organization ? " · " + me.scope_label : ""}`}</small>
            </div>
          </div>
          <NavLink to="/account" className="nav-link" style={{ padding: "8px 0 0" }}>Account</NavLink>
          <button onClick={signOut}>Sign out</button>
        </div>
      </nav>
      <TabBar inOps={inOps} me={me} />
      <main className="main">
        {inactive}
        <Outlet />
      </main>
    </div>
  );
}
