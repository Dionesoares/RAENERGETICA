import { Router } from "express";
import { sql, sqlOne } from "../db.js";
import { resolveCaller } from "../auth.js";
import {
  TABLE_NAMES,
  PUBLIC_READ,
  PUBLIC_INSERT,
  dbColumn,
  mapRow,
  cleanPayload,
} from "../tables.js";

const router = Router();

function assertTable(name) {
  if (!TABLE_NAMES.has(name)) {
    throw Object.assign(new Error(`Tabela não permitida: ${name}`), { status: 404 });
  }
}

function parseSort(sort) {
  if (typeof sort !== "string" || !sort) return null;
  const descending = sort.startsWith("-");
  const column = dbColumn(descending ? sort.slice(1) : sort);
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(column)) {
    throw Object.assign(new Error("Sort inválido"), { status: 400 });
  }
  return { column, ascending: !descending };
}

function canRead(table, caller) {
  if (PUBLIC_READ.has(table)) return true;
  if (!caller) return false;
  if (caller.role === "admin") return true;
  if (caller.role === "technician" && ["tasks", "service_reports", "technicians"].includes(table)) {
    return true;
  }
  if (table === "profiles" && caller) return true;
  return false;
}

function canWrite(table, caller, method) {
  if (method === "POST" && PUBLIC_INSERT.has(table)) return true;
  if (!caller) return false;
  if (caller.role === "admin") return true;
  if (caller.role === "technician" && ["service_reports", "tasks"].includes(table)) return true;
  return false;
}

router.get("/:table", async (req, res, next) => {
  try {
    const table = req.params.table;
    assertTable(table);
    const caller = await resolveCaller(req);
    if (!canRead(table, caller)) {
      throw Object.assign(new Error("Sem permissão"), { status: 401 });
    }

    const match = { ...req.query };
    delete match.sort;
    const sort = parseSort(req.query.sort);

    const where = [];
    const params = [];
    for (const [key, value] of Object.entries(match)) {
      const column = dbColumn(key);
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(column)) continue;
      params.push(String(value));
      if (column === "email" || column === "technician_email") {
        where.push(`lower(${column}) = lower($${params.length})`);
      } else {
        where.push(`${column} = $${params.length}`);
      }
    }

    if (caller?.role === "technician" && table === "tasks") {
      params.push(caller.email);
      where.push(`lower(coalesce(technician_email, '')) = lower($${params.length})`);
    }
    if (caller?.role === "technician" && table === "service_reports") {
      params.push(caller.email);
      where.push(`lower(coalesce(technician_email, '')) = lower($${params.length})`);
    }
    if (caller?.role !== "admin" && table === "profiles" && caller) {
      params.push(caller.id);
      where.push(`id::text = $${params.length}`);
    }

    let query = `select * from public.${table}`;
    if (where.length) query += ` where ${where.join(" and ")}`;
    if (sort) query += ` order by ${sort.column} ${sort.ascending ? "asc" : "desc"} nulls last`;

    const rows = await sql(query, params);
    res.json(rows.map(mapRow));
  } catch (error) {
    next(error);
  }
});

router.post("/:table", async (req, res, next) => {
  try {
    const table = req.params.table;
    assertTable(table);
    const caller = await resolveCaller(req);
    if (!canWrite(table, caller, "POST")) {
      if (!caller) throw Object.assign(new Error("Não autenticado"), { status: 401 });
      throw Object.assign(new Error("Sem permissão"), { status: 403 });
    }

    const body = cleanPayload(table, req.body || {});
    const keys = Object.keys(body).filter((key) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key));
    if (!keys.length) {
      throw Object.assign(new Error("Payload vazio"), { status: 400 });
    }

    const params = keys.map((key) => body[key]);
    const placeholders = keys.map((_, index) => `$${index + 1}`);
    const row = await sqlOne(
      `insert into public.${table} (${keys.join(", ")}) values (${placeholders.join(", ")}) returning *`,
      params,
    );
    res.status(201).json(mapRow(row));
  } catch (error) {
    next(error);
  }
});

router.patch("/:table/:id", async (req, res, next) => {
  try {
    const table = req.params.table;
    assertTable(table);
    const caller = await resolveCaller(req);
    if (!canWrite(table, caller, "PATCH")) {
      if (!caller) throw Object.assign(new Error("Não autenticado"), { status: 401 });
      throw Object.assign(new Error("Sem permissão"), { status: 403 });
    }

    const body = cleanPayload(table, req.body || {});
    const keys = Object.keys(body).filter((key) => /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key));
    if (!keys.length) {
      throw Object.assign(new Error("Payload vazio"), { status: 400 });
    }

    const params = keys.map((key) => body[key]);
    params.push(req.params.id);
    const sets = keys.map((key, index) => `${key} = $${index + 1}`);
    const row = await sqlOne(
      `update public.${table} set ${sets.join(", ")}, updated_at = now() where id = $${params.length} returning *`,
      params,
    );
    if (!row) {
      throw Object.assign(new Error("Registro não encontrado"), { status: 404 });
    }
    res.json(mapRow(row));
  } catch (error) {
    next(error);
  }
});

router.delete("/:table/:id", async (req, res, next) => {
  try {
    const table = req.params.table;
    assertTable(table);
    const caller = await resolveCaller(req);
    if (!caller || caller.role !== "admin") {
      if (!caller) throw Object.assign(new Error("Não autenticado"), { status: 401 });
      throw Object.assign(new Error("Sem permissão"), { status: 403 });
    }

    const row = await sqlOne(`delete from public.${table} where id = $1 returning id`, [req.params.id]);
    if (!row) {
      throw Object.assign(new Error("Registro não encontrado"), { status: 404 });
    }
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

export default router;
