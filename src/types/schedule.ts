export interface ServerStatus {
  maintenance_mode: boolean;
  status: string;
  last_check?: string;
  check_interval?: number;
}

export interface PlanNotes {
  exams: { scope: string | null; subjects: string[] }[];
  info: { title: string | null; items: string[] }[];
}

export interface Plan {
  id: string;
  notes?: PlanNotes | null; // exams + extra info from around the Excel table
  html: string;
  htmlPerGroup?: Record<string, string>; // Individual HTML for each group in mixed plans
  timestamp: string;
  category: string | null;
  groups?: Record<string, string[]>;
  mixed?: boolean; // Flag indicating this is a mixed plan
  companion?: PlanPart; // on-line lectures of weekend studies (older backends)
  parts?: PlanPart[]; // other sheets of a plan published in parts (on-line lectures, one sheet per meeting)
  meeting?: string; // the meeting of this sheet when the plan has one sheet per meeting
  meetingBySource?: Record<string, string | undefined>; // merged plans: meeting of each sheet
  zjazdy?: Record<string, string[]>; // meeting number -> ISO dates (plans listing "zj.2,3")
  stale?: PlanStale; // the published version may be older than the file on PUW
  zjazdyBySource?: Record<string, Record<string, string[]> | undefined>; // merged plans: calendar of each sheet
}

export interface PlanStale {
  since?: string | null;
  kind: 'changed' | 'unreachable'; // the file is known to differ / could not be fetched
}

export interface PlanPart {
  label: string;
  groups: Record<string, string>;
  zjazdy?: Record<string, string[]>;
  meeting?: string | null; // cells without "zj.N" belong to this meeting
}

export interface PlanData {
  groups: string[] | Record<string, any>; // Can be array or object from API
  timestamp: string;
  mixed?: boolean;
  groupColumnInfo?: Record<string, number>;
}

export interface Comparison {
  timestamp: string;
  newer_plan_timestamp: string;
  older_plan_timestamp: string;
  results: Record<string, string>;
}

export interface PlansResponse {
  plans: Record<string, PlanData>;
}

export interface Activity {
  id: string;
  title: string;
  content: string;
  type: 'folder' | 'resource' | 'page' | 'label';
  url?: string;
  created_at: string;
  content_html?: string;
  content_text?: string;
  images?: Array<{
    src: string;
    alt: string;
  }>;
}

export interface SelectionState {
  category: string;
  faculty: string;
  plan: string;
  group: string;
  specialization?: string; // For mixed plans - specialization group
  selectedGroups?: string[]; // For mixed plans - multiple group selection
}

export interface WeekRange {
  start: Date;
  end: Date;
}

export interface PlanGroup {
  id: string;
  name: string;
  short_name?: string; // e.g. "rok 2, semestr 3 · I stopnia · PUW · zjazdy on-line"
  display_name?: string; // full readable name incl. faculty
  year?: number | null; // structured fields used to build a translated label
  semester?: number | null;
  degree?: string | null; // "I stopnia" | "II stopnia" | "jednolite magisterskie"
  variant?: string | null; // e.g. "zjazdy on-line", comma-joined when several
  groups: string[] | Record<string, any>; // Can be array or object from API
  timestamp: string;
  mixed?: boolean; // Flag for mixed plans
  groupColumnInfo?: Record<string, number>; // Column count per group
}