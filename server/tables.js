/** Whitelist of public tables the API may touch. */
export const TABLES = {
  Client: "clients",
  Contract: "contracts",
  Product: "products",
  Banner: "banners",
  Partner: "partners",
  Technician: "technicians",
  Task: "tasks",
  Transaction: "transactions",
  ServiceReport: "service_reports",
  QuoteRequest: "quote_requests",
  Profile: "profiles",
};

export const TABLE_NAMES = new Set(Object.values(TABLES));

/** Tables anyone can read without login. */
export const PUBLIC_READ = new Set(["products", "banners", "partners"]);

/** Tables anyone can insert without login. */
export const PUBLIC_INSERT = new Set(["quote_requests"]);

/** Sort/filter aliases used by the frontend Base44-style client. */
export function dbColumn(name) {
  if (name === "created_date") return "created_at";
  if (name === "updated_date") return "updated_at";
  return name;
}

export function mapRow(row) {
  if (!row) return row;
  return {
    ...row,
    created_date: row.created_date || row.created_at,
    updated_date: row.updated_date || row.updated_at,
    full_name: row.full_name || row.name,
  };
}

export function cleanPayload(table, payload = {}) {
  const body = { ...payload };
  delete body.id;
  delete body.created_date;
  delete body.updated_date;
  delete body.created_at;
  delete body.updated_at;
  delete body.created_by_id;
  if (table !== "profiles") delete body.full_name;
  return body;
}
