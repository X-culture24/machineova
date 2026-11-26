import type { CheckinFacets, CheckinQuery, FacetValue } from "../api";

/** The member filters a check-in list or its turnout can take. */
export type MemberFilters = Pick<CheckinQuery,
  "sex" | "age_group" | "tribe" | "phone" | "county" | "constituency" | "ward" | "region" | "home_county" | "station" | "by">;
type Key = keyof MemberFilters;

export const sexLabel = (v: string) => (v === "F" ? "Female" : v === "M" ? "Male" : v);
const regionLabel = (v: string) => (v === "in" ? "In region" : v === "out" ? "Out of region" : v);
const phoneLabel = (v: string) => (v === "with" ? "Phone recorded" : v === "without" ? "No phone" : v);
const titleCase = (v: string) => v.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

const filters: Record<Key, { label: string; format?: (v: string) => string }> = {
  sex: { label: "Gender", format: sexLabel },
  age_group: { label: "Age group" },
  tribe: { label: "Tribe", format: titleCase },
  phone: { label: "Phone", format: phoneLabel },
  county: { label: "County" },
  constituency: { label: "Constituency" },
  ward: { label: "Ward" },
  region: { label: "Region", format: regionLabel },
  home_county: { label: "Home county" },
  station: { label: "Polling station" },
  by: { label: "Checked in by" },
};

/** One filter: the values present in the list, with counts. Hidden when there's nothing to pick. */
export function FacetSelect({ label, value, values, format, onChange }: {
  label: string; value?: string; values?: FacetValue[]; format?: (v: string) => string; onChange: (v: string) => void;
}) {
  if (!values?.length && !value) return null;
  return (
    <select className="input" aria-label={label} value={value ?? ""} onChange={(e) => onChange(e.target.value)}>
      <option value="">{`All · ${label.toLowerCase()}`}</option>
      {(values ?? []).map((f) => <option key={f.value} value={f.value}>{`${f.label || (format ? format(f.value) : f.value)} (${f.count.toLocaleString()})`}</option>)}
    </select>
  );
}

/** The filters in `keys` order, from the facets of the list being filtered. Tribe
 *  only appears when the server has it switched on (the facets then carry it). */
export function CheckinFilterBar({ facets, value, onChange, keys, children }: {
  facets?: CheckinFacets | null; value: MemberFilters; onChange: (next: MemberFilters) => void; keys: Key[]; children?: React.ReactNode;
}) {
  const set = (key: Key, v: string) => onChange({ ...value, [key]: v || undefined });
  const active = Object.values(value).some(Boolean);
  return (
    <div className="toolbar" aria-label="Filter members">
      {keys.map((key) => (
        <FacetSelect key={key} label={filters[key].label} value={value[key]} values={facets?.[key as keyof CheckinFacets]}
          format={filters[key].format} onChange={(v) => set(key, v)} />
      ))}
      {active && <button type="button" className="btn ghost" onClick={() => onChange({})}>Clear filters</button>}
      {children}
    </div>
  );
}
