// Typed client for the Checkin Go API.

export type Role = "owner" | "admin" | "event_manager" | "member" | "checker" | "viewer" | "executive" | "chief_agent" | "manager" | "agent";

export interface Me {
  id: string;
  name: string;
  email: string;
  role: Role;
  platform_admin: boolean;
  module_events: boolean;
  module_mobilization: boolean;
  organization: {
    id: string;
    name: string;
    active: boolean;
    accent_color: string;
    /** "standard" (voters, mobilize) or "sdics_chiefs" (chiefs, onboarding): see terms.ts */
    vocabulary: "standard" | "sdics_chiefs";
    boundary: { county: string | null; constituency: string | null; ward: string | null };
  } | null;
  scope: { county: string | null; constituency: string | null; ward: string | null };
  scope_label: string;
}

export type CoverageLevel = "national" | "county" | "constituency" | "ward";
export type EventGeography = { name: string; constituencies: { name: string; wards: { name: string; stations: { code: string; name: string }[] }[] }[] };
export type EventStation = { code: string; name: string; county: string; constituency: string; ward: string; registered: number; reached: number };

export interface EventItem {
  coverage_level: CoverageLevel | null;
  polling_station_code: string | null;
  id: string;
  name: string;
  venue: string;
  county: string | null;
  constituency: string | null;
  ward: string | null;
  starts_at: string;
  ends_at: string | null;
  active: boolean;
  region_restricted: boolean;
  list_only: boolean;
  checkins: number;
  unique: number;
  out_of_region: number;
  assigned: number;
  participants: number;
  first_checkin_at: string | null; // when it actually started (first check-in)
  created_at: string;
}

export interface Drive {
  id: string;
  name: string;
  county: string | null;
  constituency: string | null;
  ward: string | null;
  target: number;
  target_date: string | null;
  active: boolean;
  mobilized: number;
  remaining: number;
  progress: number;
  assigned: number;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: Role;
  module_events: boolean;
  module_mobilization: boolean;
  active: boolean;
  /** Set on creation when an invitation link was emailed instead of a password. */
  invited?: boolean;
}

export interface CoverageRow {
  area: string;
  registered: number;
  reached: number;
  coverage: number;
  remaining: number;
  status: "strong" | "moderate" | "low" | "critical" | "not_started";
}

export interface Coverage {
  level: "county" | "constituency" | "ward" | "polling_center";
  label: string;
  reached: number;
  registered: number;
  coverage: number;
  remaining: number;
  not_registered: number;
  female: number;
  male: number;
  top_age_group: string | null;
  rows: CoverageRow[] | null;
  push_here_next: CoverageRow[] | null;
}

export interface RegistrationStats {
  level: "county" | "sub_county";
  label: string;
  built_at: string | null;
  adults: number;
  registered: number;
  rows: { area: string; adults: number; registered: number; unregistered: number; rate: number }[];
}

export interface AuditEntry {
  at: string;
  actor: string | null;
  action: string;
  path: string;
  status: number;
  ip: string | null;
}

/** Where a person comes from per their national ID record. */
export interface HomeArea {
  county?: string;
  sub_county?: string;
  division?: string;
  location?: string;
  sub_location?: string;
  village?: string;
}

export const homeLine = (h?: HomeArea | null) =>
  h
    ? [h.village, h.sub_location, h.location, h.sub_county, h.county]
        .filter((p, i, all): p is string => !!p && all.indexOf(p) === i)
        .join(", ")
    : "";

export interface Voter {
  national_id: string;
  name: string;
  sex: "F" | "M" | "";
  dob: string;
  age: number;
  county: string;
  constituency: string;
  ward: string;
  polling_center?: string;
  /** Voter registration date (YYYY-MM-DD), registered voters only. */
  registered_on?: string;
  /** Which reference resolved the ID: the voter register, or national ID records only. */
  source: "voter_register" | "id_registry";
  /** Home area from the national ID record. */
  home?: HomeArea | null;
}

export interface Prior {
  at: string;
  by: string;
  where?: string;
}

export interface Lookup {
  status: "ready" | "already_checked_in" | "not_on_list" | "already_mobilized";
  voter: Voter | null;
  in_register: boolean;
  /** On the voter register specifically (false for ID-registry-only matches). */
  registered_voter?: boolean;
  in_region?: boolean;
  previous?: Prior | null;
}

export type ParticipantFilter = "" | "selected" | "general";

export interface PersonRecord {
  selected_participant?: boolean;
  id: string;
  national_id: string;
  name: string;
  sex: "F" | "M";
  age?: number | null;
  age_group?: string;
  phone: string | null;
  county: string;
  constituency: string;
  ward: string;
  in_region?: boolean;
  home_county?: string | null;
  at: string;
  by: string;
  by_id?: string;
  group_id: string;
  group_name: string;
  station_code?: string;
  station?: string;
}

/** Filters and sort for the check-in list (all optional). */
export interface CheckinQuery {
  event_id?: string; q?: string; participants?: ParticipantFilter; export?: string;
  sex?: string; age_group?: string; county?: string; constituency?: string; ward?: string;
  region?: "" | "in" | "out"; home_county?: string; by?: string; station?: string; tribe?: string; phone?: "" | "with" | "without";
  sort?: string; dir?: "asc" | "desc";
}

export interface FacetValue { value: string; label?: string; count: number }
export type CheckinFacets = Record<"sex" | "age_group" | "county" | "constituency" | "ward" | "region" | "home_county", FacetValue[]> & { by?: FacetValue[]; station?: FacetValue[]; phone?: FacetValue[]; tribe?: FacetValue[] };

export interface NameCount {
  name: string;
  count: number;
}

export interface Dashboard {
  total_events: number;
  active_events: number;
  voters_mobilized: number;
  active_regions: number;
  team_members: number;
  checkins_7d: number;
  top_regions: NameCount[];
  recent_events: EventItem[];
}

export interface CheckinInsights {
  event: EventItem;
  day: string;
  total: number;
  unique: number;
  in_region_rate: number;
  peak_hour: number | null;
  by_hour: { hour: number; count: number }[];
  female: number;
  male: number;
}

export interface Pace {
  days_left: number;
  to_hit_target: number;
  pace_needed: number;
  current_pace: number;
  status: "ahead" | "on_track" | "behind" | "reached";
  momentum: "rising" | "steady" | "cooling";
}

export interface MobilizationInsights {
  drive: Drive;
  today: number;
  top_mobilizers: NameCount[];
  daily: { day: string; count: number }[];
  pace: Pace | null;
}

export interface OrgSummary {
  id: string;
  name: string;
  slug: string;
  boundary_county: string | null;
  boundary_constituency: string | null;
  active: boolean;
  trial: boolean;
  accent_color: string;
  members: number;
  events: number;
  mobilized: number;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
    public body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const TOKEN_KEY = "checkin.token";

export const token = {
  get(): string | null {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set(t: string | null) {
    try {
      if (t) localStorage.setItem(TOKEN_KEY, t);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* storage unavailable: session lasts for this tab only */
    }
  },
};

let onUnauthorized: () => void = () => {};
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

const BASE = import.meta.env.VITE_API_URL ?? "";

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const t = token.get();
  if (t) headers.Authorization = `Bearer ${t}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/api/auth/login")) onUnauthorized();
    throw new ApiError(res.status, data.error ?? res.statusText, data.code, data);
  }
  return data as T;
}

const qs = (params: Record<string, string | undefined>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};

export type PersonInput = {
  national_id: string;
  name?: string;
  sex?: string;
  dob?: string;
  phone?: string;
  county?: string;
  constituency?: string;
  ward?: string;
};

export type LoginResult = { token: string; expires_at: string; user: Me };
export type OtpChallenge = { otp_required: true; otp_token: string; sent_to: string; expires_in: number };

export const api = {
  /** A dashboard account gets an emailed-code challenge instead of a token
   *  (backend login_otp.go); finish with verifyOtp. */
  login: (login: string, password: string) =>
    request<LoginResult | OtpChallenge>("POST", "/api/auth/login", { login, password }),
  verifyOtp: (otp_token: string, code: string) =>
    request<LoginResult>("POST", "/api/auth/login/verify-otp", { otp_token, code }),
  me: () => request<Me>("GET", "/api/me"),
  changePassword: (current_password: string, new_password: string) =>
    request<void>("POST", "/api/auth/change-password", { current_password, new_password }),

  dashboard: () => request<Dashboard>("GET", "/api/dashboard"),
  trainingReport: () => request<TrainingReport>("GET", "/api/training/report"),

  issues: (f: { event_id?: string; category?: string; status?: string; q?: string } = {}) =>
    request<{ items: Issue[] }>("GET", `/api/issues${qs(f)}`),
  createIssue: (b: IssueInput) => request<Issue>("POST", "/api/issues", b),
  updateIssue: (id: string, b: IssueInput) => request<Issue>("PATCH", `/api/issues/${id}`, b),
  issueChief: (eventId: string, nationalId: string) =>
    request<{ name: string; phone: string; location: string }>("GET", `/api/issues/chief${qs({ event_id: eventId, national_id: nationalId })}`),
  issuesReport: () => request<IssuesReport>("GET", "/api/issues/report"),

  events: (activeOnly = false) =>
    request<{ summary: { total: number; active: number; closed: number; checkins: number }; items: EventItem[] }>(
      "GET",
      `/api/events${qs({ active: activeOnly ? "true" : undefined })}`,
    ),
  event: (id: string) => request<{ event: EventItem; assigned_users: Member[] }>("GET", `/api/events/${id}`),
  eventGeography: () => request<{ counties: EventGeography[] }>("GET", "/api/events/geography"),
  eventStationCoverage: (id: string, member: Pick<CheckinQuery, "sex" | "age_group" | "tribe" | "phone"> = {}) =>
    request<EventStation[]>("GET", `/api/events/${id}/station-coverage${qs(member as Record<string, string | undefined>)}`),
  createEvent: (body: Partial<EventItem>) => request<EventItem>("POST", "/api/events", body),
  updateEvent: (id: string, body: Partial<EventItem>) => request<EventItem>("PATCH", `/api/events/${id}`, body),
  setEventAssignments: (id: string, user_ids: string[]) =>
    request<{ assigned: number }>("PUT", `/api/events/${id}/assignments`, { user_ids }),
  eventParticipants: (id: string) => request<string[]>("GET", `/api/events/${id}/participants`),
  setEventParticipants: (id: string, national_ids: string[]) =>
    request<{ participants: number }>("PUT", `/api/events/${id}/participants`, { national_ids }),

  checkinLookup: (event_id: string, national_id: string) =>
    request<Lookup>("GET", `/api/checkins/lookup${qs({ event_id, national_id })}`),
  checkin: (event_id: string, p: PersonInput) =>
    request<{ id: string; in_region: boolean; name: string }>("POST", "/api/checkins", { event_id, ...p }),
  checkins: (params: CheckinQuery = {}) =>
    request<PersonRecord[]>("GET", `/api/checkins${qs(params as Record<string, string | undefined>)}`),
  checkinFacets: (params: { event_id?: string; participants?: ParticipantFilter } = {}) =>
    request<CheckinFacets>("GET", `/api/checkins/facets${qs(params)}`),

  drives: (activeOnly = false) =>
    request<{
      summary: {
        active_regions: number;
        mobilized: number;
        target: number;
        boundary_county: string | null;
        boundary_constituency: string | null;
        org_active: boolean;
      };
      items: Drive[];
    }>("GET", `/api/drives${qs({ active: activeOnly ? "true" : undefined })}`),
  drive: (id: string) => request<{ drive: Drive; assigned_users: Member[] }>("GET", `/api/drives/${id}`),
  createDrive: (body: Partial<Drive>) => request<Drive>("POST", "/api/drives", body),
  updateDrive: (id: string, body: Partial<Drive>) => request<Drive>("PATCH", `/api/drives/${id}`, body),
  setDriveAssignments: (id: string, user_ids: string[]) =>
    request<{ assigned: number }>("PUT", `/api/drives/${id}/assignments`, { user_ids }),

  mobilizeLookup: (national_id: string) =>
    request<Lookup>("GET", `/api/mobilizations/lookup${qs({ national_id })}`),
  mobilize: (drive_id: string, p: PersonInput) =>
    request<{ id: string; name: string }>("POST", "/api/mobilizations", { drive_id, ...p }),
  mobilizations: (params: { drive_id?: string; q?: string } = {}) =>
    request<PersonRecord[]>("GET", `/api/mobilizations${qs(params)}`),

  checkinInsights: (event_id: string, day?: string) =>
    request<CheckinInsights>("GET", `/api/insights/checkins${qs({ event_id, day })}`),
  mobilizationInsights: (drive_id: string) =>
    request<MobilizationInsights>("GET", `/api/insights/mobilization${qs({ drive_id })}`),

  team: () => request<Member[]>("GET", "/api/team"),
  createMember: (body: Partial<Member> & { password?: string }) => request<Member>("POST", "/api/team", body),
  sendInvite: (id: string) =>
    request<{ ok: boolean; sent_to: string; email_configured: boolean }>("POST", `/api/team/${id}/invite`, {}),
  forgotPassword: (login: string) => request<{ ok: boolean; message: string }>("POST", "/api/auth/forgot", { login }),
  redeemLink: (token: string, password: string) =>
    request<{ ok: boolean; email: string }>("POST", "/api/auth/redeem", { token, password }),
  audit: (params: { q?: string; before?: string }) =>
    request<AuditEntry[]>("GET", `/api/audit${qs({ q: params.q, before: params.before, limit: "100" })}`),
  coverage: (group: { event_id?: string; drive_id?: string }, drill: { constituency?: string; ward?: string } = {}) =>
    request<Coverage>("GET", `/api/insights/coverage${qs({ ...group, ...drill })}`),
  registration: () => request<RegistrationStats>("GET", "/api/insights/registration"),
  appInfo: () => request<{ available: boolean; size?: number; updated_at?: string }>("GET", "/api/app"),
  /** Downloads the field app with the signed-in user's token (the APK is not public). */
  downloadApp: async () => {
    const res = await fetch(BASE + "/api/app/download", { headers: { Authorization: `Bearer ${token.get()}` } });
    if (!res.ok) throw new ApiError(res.status, "Download failed");
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = "Checkin.apk";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  updateMember: (id: string, body: Partial<Member>) => request<Member>("PATCH", `/api/team/${id}`, body),

  orgs: () => request<OrgSummary[]>("GET", "/api/platform/organizations"),
  createOrg: (body: {
    name: string;
    boundary_county?: string;
    boundary_constituency?: string;
    owner_name: string;
    owner_email: string;
    owner_password: string;
    contact_email?: string;
    accent_color?: string;
    trial?: boolean;
    vocabulary?: "standard" | "sdics_chiefs";
  }) => request<OrgSummary>("POST", "/api/platform/organizations", body),
  platformRegions: () => request<RegisterCounty[]>("GET", "/api/platform/regions"),
  platformStations: (p: { county?: string; constituency?: string; ward?: string; q?: string; page?: number; sort?: string; dir?: string }) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...p, page_size: 25 })) if (v !== undefined && v !== "") u.set(k, String(v));
    return request<{ items: RegisterStation[]; total: number; page: number; page_size: number; registered_voters: number }>("GET", `/api/platform/stations?${u}`);
  },
  createStation: (body: { name: string; county: string; constituency: string; ward: string; registered_voters: number }) =>
    request<{ station: RegisterStation; added_to_elections: number }>("POST", "/api/platform/stations", body),
  updateStation: (code: string, body: { name?: string; ward?: string; registered_voters?: number }) =>
    request<RegisterStation>("PATCH", `/api/platform/stations/${encodeURIComponent(code)}`, body),
  deleteStation: (code: string) => request<void>("DELETE", `/api/platform/stations/${encodeURIComponent(code)}`),
  platformOverview: () =>
    request<{ organizations: number; active: number; trial: number; members: number; stations: number; agents: number }>(
      "GET",
      "/api/platform/overview",
    ),
  org: (id: string) =>
    request<{
      organization: OrgSummary;
      details: { accent_color: string; contact_email: string | null; trial: boolean; stations: number; agents: number };
      admins: Member[];
    }>("GET", `/api/platform/organizations/${id}`),
  deleteOrg: (id: string, confirm_name: string) => request<void>("DELETE", `/api/platform/organizations/${id}`, { confirm_name }),
  templates: () =>
    request<{
      templates: { key: string; name: string; purpose: string; subject: string; body: string; updated_at: string }[];
      merge_fields: string[];
    }>("GET", "/api/platform/email-templates"),
  saveTemplate: (key: string, subject: string, body: string) =>
    request<void>("PUT", `/api/platform/email-templates/${key}`, { subject, body }),
  updateOrg: (id: string, body: { active?: boolean; name?: string; trial?: boolean }) =>
    request<OrgSummary>("PATCH", `/api/platform/organizations/${id}`, body),
};

/** The shared polling-station register (maintained by platform admins). */
export interface RegisterStation {
  code: string;
  name: string;
  county: string;
  constituency: string;
  ward: string;
  registered_voters: number;
  elections: number;
  in_use: boolean;
}

export interface RegisterCounty {
  name: string;
  stations: number;
  constituencies: { name: string; stations: number; wards: { name: string; stations: number }[] }[];
}

/** SDICS chiefs training: one row per county training (GET /api/training/report). */
export interface TrainingRow {
  event_id: string;
  name: string;
  county: string;
  held_on: string | null; // YYYY-MM-DD of the first check-in; null = not held yet
  first_at: string | null;
  last_at: string | null;
  present: number;
  phones: number;
  out_region: number;
  female: number;
  male: number;
  // SDICS figures (null when SDICS can't be read)
  sdics_chiefs: number | null;
  with_account: number | null;
  signed_in: number | null;
  first_signin_day: number | null;
}

export interface TrainingReport {
  trainings: TrainingRow[];
  days: { day: string; total: number; hours: { hour: number; count: number }[] }[];
  sdics: boolean;
  onboarding: { day: string; county: string; count: number }[];
  generated_at: string;
}


// ---- Training issues (problems met in the field) ----
export type IssueCategory = "internet" | "device" | "location" | "account" | "app" | "other";
export const issueCategoryLabel: Record<IssueCategory, string> = {
  internet: "Connectivity",
  device: "Device or equipment",
  location: "Venue, location or coverage",
  account: "Sign-in / PIN / account",
  app: "Check-in, dashboard or app",
  other: "Other",
};
export interface IssueInput {
  event_id: string | null;
  category: IssueCategory | "";
  chief_name: string;
  national_id: string;
  phone: string;
  location: string;
  description: string;
  action_taken: string;
  status: "open" | "resolved";
}
export interface Issue extends Omit<IssueInput, "category"> {
  id: string;
  category: IssueCategory;
  event_name: string | null;
  event_county: string | null;
  reported_by: string;
  reported_at: string;
  resolved_at: string | null;
}
export interface IssueTraining {
  event_id: string;
  name: string;
  venue: string;
  county: string;
  starts_at: string;
  active: boolean;
  held_on: string | null;
  first_at: string | null;
  last_at: string | null;
  present: number;
  phones: number;
  out_region: number;
  issues: number;
  open: number;
  by_category: Partial<Record<IssueCategory, number>>;
}
export interface IssuesReport {
  organization: string;
  generated_at: string;
  trainings: IssueTraining[];
  issues: Issue[];
  by_category: Partial<Record<IssueCategory, number>>;
  open: number;
}
