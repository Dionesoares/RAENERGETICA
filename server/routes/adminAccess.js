import { Router } from "express";
import { hashPassword } from "better-auth/crypto";
import { randomUUID } from "node:crypto";
import { resolveCaller, requireRole, ensureProfile } from "../auth.js";
import { sql, sqlOne } from "../db.js";

const router = Router();

router.post("/admin-access", async (req, res, next) => {
  try {
    const caller = await resolveCaller(req);
    requireRole(caller, ["admin"]);

    const email = String(req.body?.email || "").trim().toLowerCase();
    const name = req.body?.name || "Administrador";
    const password = String(req.body?.password || "");
    const action = String(req.body?.action || "upsert");
    const siteUrl = (process.env.APP_URL || "http://localhost:5173").replace(/\/$/, "");

    if (!email) {
      throw Object.assign(new Error("Email é obrigatório"), { status: 400 });
    }

    const existing = await sqlOne(`select * from "user" where lower(email) = lower($1)`, [email]);

    if (action === "revoke") {
      if (!existing) throw Object.assign(new Error("Usuário não encontrado"), { status: 404 });
      if (existing.id === caller.id) {
        throw Object.assign(new Error("Você não pode remover o próprio acesso."), { status: 400 });
      }
      await sql(`update "user" set role = 'user', "updatedAt" = now() where id = $1`, [existing.id]);
      await sql(`update public.profiles set role = 'user', updated_at = now() where id::text = $1 or lower(email) = lower($2)`, [
        existing.id,
        email,
      ]);
      return res.json({ success: true, message: `Acesso administrativo removido de ${email}` });
    }

    if (password && password.length < 6) {
      throw Object.assign(new Error("A senha deve ter no mínimo 6 caracteres"), { status: 400 });
    }

    let userId = existing?.id;
    if (!existing) {
      if (!password) {
        throw Object.assign(new Error("Defina uma senha para o novo administrador."), { status: 400 });
      }
      userId = randomUUID();
      const hashed = await hashPassword(password);
      await sql(
        `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role)
         values ($1, $2, $3, true, now(), now(), 'admin')`,
        [userId, name, email],
      );
      await sql(
        `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
         values ($1, $2, 'credential', $3, $4, now(), now())`,
        [randomUUID(), userId, userId, hashed],
      );
    } else {
      await sql(`update "user" set name = $2, role = 'admin', "emailVerified" = true, "updatedAt" = now() where id = $1`, [
        existing.id,
        name,
      ]);
      if (password) {
        const hashed = await hashPassword(password);
        const account = await sqlOne(
          `select id from "account" where "userId" = $1 and "providerId" = 'credential' limit 1`,
          [existing.id],
        );
        if (account) {
          await sql(`update "account" set password = $2, "updatedAt" = now() where id = $1`, [account.id, hashed]);
        } else {
          await sql(
            `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
             values ($1, $2, 'credential', $3, $4, now(), now())`,
            [randomUUID(), existing.id, existing.id, hashed],
          );
        }
      }
    }

    await ensureProfile({ id: userId, email, full_name: name, role: "admin" });

    res.json({
      success: true,
      message: `Acesso de administrador liberado para ${email}`,
      adminLoginUrl: `${siteUrl}/admin/login`,
    });
  } catch (error) {
    next(error);
  }
});

router.post("/technician-access", async (req, res, next) => {
  try {
    const caller = await resolveCaller(req);
    requireRole(caller, ["admin"]);

    const email = String(req.body?.email || "").trim().toLowerCase();
    const name = req.body?.name || "Técnico";
    const password = String(req.body?.password || "");
    const phone = req.body?.phone || null;

    if (!email) throw Object.assign(new Error("Email é obrigatório"), { status: 400 });
    if (password && password.length < 6) {
      throw Object.assign(new Error("A senha deve ter no mínimo 6 caracteres"), { status: 400 });
    }

    let user = await sqlOne(`select * from "user" where lower(email) = lower($1)`, [email]);
    if (!user) {
      if (!password) throw Object.assign(new Error("Defina uma senha para o técnico."), { status: 400 });
      const userId = randomUUID();
      const hashed = await hashPassword(password);
      await sql(
        `insert into "user" (id, name, email, "emailVerified", "createdAt", "updatedAt", role)
         values ($1, $2, $3, true, now(), now(), 'user')`,
        [userId, name, email],
      );
      await sql(
        `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
         values ($1, $2, 'credential', $3, $4, now(), now())`,
        [randomUUID(), userId, userId, hashed],
      );
      user = { id: userId, email, name };
    } else if (password) {
      const hashed = await hashPassword(password);
      const account = await sqlOne(
        `select id from "account" where "userId" = $1 and "providerId" = 'credential' limit 1`,
        [user.id],
      );
      if (account) {
        await sql(`update "account" set password = $2, "updatedAt" = now() where id = $1`, [account.id, hashed]);
      } else {
        await sql(
          `insert into "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
           values ($1, $2, 'credential', $3, $4, now(), now())`,
          [randomUUID(), user.id, user.id, hashed],
        );
      }
      await sql(`update "user" set name = $2, "updatedAt" = now() where id = $1`, [user.id, name]);
    }

    await ensureProfile({ id: user.id, email, full_name: name, role: "user" });

    const tech = await sqlOne(`select id from public.technicians where lower(email) = lower($1)`, [email]);
    if (!tech) {
      await sql(
        `insert into public.technicians (name, email, phone) values ($1, $2, $3)`,
        [name, email, phone],
      );
    } else {
      await sql(
        `update public.technicians set name = $2, phone = coalesce($3, phone), updated_at = now() where id = $1`,
        [tech.id, name, phone],
      );
    }

    const siteUrl = (process.env.APP_URL || "http://localhost:5173").replace(/\/$/, "");
    res.json({
      success: true,
      message: `Acesso de técnico liberado para ${email}`,
      technicianLoginUrl: `${siteUrl}/tecnico/login`,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
