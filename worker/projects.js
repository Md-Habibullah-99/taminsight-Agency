/**
 * Projects (filed in year / month folders), money receipts and the data export.
 * A project collects the invoices and money receipts of one job; its transaction history is
 * every invoice (billed) and receipt (received) in date order.
 */

const BRANDS = ['taminsight', 'interspace'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const s = (v, max) => String(v ?? '').trim().slice(0, max);
const money = (v) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[,৳\s]|BDT/gi, ''));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
};
const idOrNull = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Year and month (1-12) of a YYYY-MM-DD date, or of today when it's missing. */
export function period(date) {
  const d = DATE_RE.test(date || '') ? date : new Date().toISOString().slice(0, 10);
  return { year: Number(d.slice(0, 4)), month: Number(d.slice(5, 7)) };
}

/** Creates a project and returns its id. */
export async function createProject(env, { name, client = '', date, sourceInvoiceId = null }) {
  const { year, month } = period(date);
  const row = await env.DB.prepare(
    'INSERT INTO projects (name, client, year, month, source_invoice_id) VALUES (?, ?, ?, ?, ?) RETURNING id',
  ).bind(s(name, 200) || 'Untitled project', s(client, 200), year, month, sourceInvoiceId).first();
  return row.id;
}

export async function projectExists(env, id) {
  return !!(id && (await env.DB.prepare('SELECT id FROM projects WHERE id = ?').bind(id).first()));
}

/**
 * The project an invoice or receipt goes into. `requested` is a project id, 'new', or
 * undefined (keep `current`; with no current project, make a new one).
 */
export async function resolveProject(env, HttpError, requested, current, makeNew) {
  if (requested === 'new' || (requested === undefined && !current)) return makeNew();
  if (requested === undefined) return current;
  const id = idOrNull(requested);
  if (!id || !(await projectExists(env, id))) throw new HttpError(422, 'That project does not exist.');
  return id;
}

// ---------------------------------------------------------------- shapes

const AGG = `
  (SELECT COUNT(*) FROM invoices i WHERE i.project_id = p.id) AS invoice_count,
  (SELECT COALESCE(SUM(i.grand_total), 0) FROM invoices i WHERE i.project_id = p.id) AS billed,
  (SELECT COUNT(*) FROM receipts r WHERE r.project_id = p.id) AS receipt_count,
  (SELECT COALESCE(SUM(r.amount), 0) FROM receipts r WHERE r.project_id = p.id) AS received`;

const toProject = (r) => ({
  id: r.id,
  name: r.name,
  client: r.client,
  year: r.year,
  month: r.month,
  notes: r.notes,
  invoiceCount: r.invoice_count ?? 0,
  receiptCount: r.receipt_count ?? 0,
  billed: r.billed ?? 0,
  received: r.received ?? 0,
  due: Math.round(((r.billed ?? 0) - (r.received ?? 0)) * 100) / 100,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const INVOICE_SUMMARY = `SELECT i.id, i.project_id, i.brand, i.bill_no, i.client, i.title, i.grand_total,
  COALESCE(NULLIF(json_extract(i.data, '$.date'), ''), substr(i.created_at, 1, 10)) AS date,
  json_extract(i.data, '$.advance') AS advance, i.created_at, i.updated_at FROM invoices i`;

const toInvoiceSummary = (r) => ({
  id: r.id,
  projectId: r.project_id,
  brand: r.brand,
  billNo: r.bill_no,
  client: r.client,
  title: r.title,
  date: r.date,
  grandTotal: r.grand_total,
  advance: money(r.advance),
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const toReceipt = (r, withData = false) => ({
  id: r.id,
  projectId: r.project_id,
  projectName: r.project_name ?? undefined,
  invoiceId: r.invoice_id,
  brand: r.brand,
  receiptNo: r.receipt_no,
  client: r.client,
  amount: r.amount,
  date: r.receipt_date,
  invoiceNo: r.invoice_no,
  method: r.method,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  ...(withData && { data: JSON.parse(r.data) }),
});

function cleanProject(body, HttpError) {
  const name = s(body?.name, 200);
  const year = Number(body?.year);
  const month = Number(body?.month);
  if (!name) throw new HttpError(422, 'Project name is required.');
  if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new HttpError(422, 'Year must be between 2000 and 2100.');
  if (!Number.isInteger(month) || month < 1 || month > 12) throw new HttpError(422, 'Month must be 1-12.');
  return { name, client: s(body.client, 200), year, month, notes: s(body.notes, 3000) };
}

function cleanReceipt(body, HttpError) {
  const data = body?.data;
  if (!data || typeof data !== 'object') throw new HttpError(422, 'Missing receipt data.');
  if (!BRANDS.includes(data.brand)) throw new HttpError(422, 'Unknown brand.');
  const raw = JSON.stringify(data);
  if (raw.length > 100_000) throw new HttpError(413, 'Receipt is too large.');
  const date = DATE_RE.test(data.date || '') ? data.date : '';
  return {
    brand: data.brand,
    receiptNo: s(data.receiptNo, 120) || 'Untitled',
    client: s(data.from, 200),
    amount: money(data.amount),
    date,
    invoiceNo: s(data.invoiceNo, 200),
    method: s(data.method, 200),
    invoiceId: idOrNull(body.invoiceId),
    raw,
  };
}

// ---------------------------------------------------------------- routes

export const projectRoutes = (HttpError, json) => {
  async function list(_request, env) {
    const { results } = await env.DB.prepare(
      `SELECT p.*, ${AGG} FROM projects p ORDER BY p.year DESC, p.month DESC, p.name COLLATE NOCASE`,
    ).all();
    return json({ items: results.map(toProject) });
  }

  async function get(_request, env, id) {
    const row = await env.DB.prepare(`SELECT p.*, ${AGG} FROM projects p WHERE p.id = ?`).bind(id).first();
    if (!row) throw new HttpError(404, 'Project not found.');
    const [invoices, receipts] = await Promise.all([
      env.DB.prepare(`${INVOICE_SUMMARY} WHERE i.project_id = ? ORDER BY date, i.id`).bind(id).all(),
      env.DB.prepare('SELECT * FROM receipts WHERE project_id = ? ORDER BY receipt_date, id').bind(id).all(),
    ]);
    return json({
      ...toProject(row),
      invoices: invoices.results.map(toInvoiceSummary),
      receipts: receipts.results.map((r) => toReceipt(r)),
    });
  }

  async function create(request, env) {
    const p = cleanProject(await request.json().catch(() => null), HttpError);
    const row = await env.DB.prepare(
      'INSERT INTO projects (name, client, year, month, notes) VALUES (?, ?, ?, ?, ?) RETURNING id',
    ).bind(p.name, p.client, p.year, p.month, p.notes).first();
    return get(request, env, row.id).then((r) => new Response(r.body, { status: 201, headers: r.headers }));
  }

  async function update(request, env, id) {
    const p = cleanProject(await request.json().catch(() => null), HttpError);
    const { meta } = await env.DB.prepare(
      `UPDATE projects SET name = ?, client = ?, year = ?, month = ?, notes = ?,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`,
    ).bind(p.name, p.client, p.year, p.month, p.notes, id).run();
    if (!meta.changes) throw new HttpError(404, 'Project not found.');
    return get(request, env, id);
  }

  async function remove(_request, env, id) {
    const used = await env.DB.prepare(
      'SELECT (SELECT COUNT(*) FROM invoices WHERE project_id = ?) + (SELECT COUNT(*) FROM receipts WHERE project_id = ?) AS n',
    ).bind(id, id).first();
    if (used.n) throw new HttpError(409, 'This project still has invoices or receipts. Delete them or move them to another project first.');
    const { meta } = await env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
    if (!meta.changes) throw new HttpError(404, 'Project not found.');
    return new Response(null, { status: 204 });
  }

  // ------------------------------------------------------------ receipts

  async function listReceipts(request, env) {
    const url = new URL(request.url);
    const q = url.searchParams.get('q');
    const brand = url.searchParams.get('brand');
    const where = [];
    const args = [];
    if (brand) {
      if (!BRANDS.includes(brand)) throw new HttpError(400, 'Unknown brand.');
      where.push('r.brand = ?');
      args.push(brand);
    }
    if (q) {
      where.push('(r.receipt_no LIKE ? OR r.client LIKE ? OR r.invoice_no LIKE ? OR p.name LIKE ?)');
      args.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }
    const { results } = await env.DB.prepare(
      `SELECT r.*, p.name AS project_name FROM receipts r LEFT JOIN projects p ON p.id = r.project_id
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY r.receipt_date DESC, r.id DESC LIMIT 1000`,
    ).bind(...args).all();
    return json({ items: results.map((r) => toReceipt(r)) });
  }

  async function getReceipt(_request, env, id) {
    const row = await env.DB.prepare(
      'SELECT r.*, p.name AS project_name FROM receipts r LEFT JOIN projects p ON p.id = r.project_id WHERE r.id = ?',
    ).bind(id).first();
    if (!row) throw new HttpError(404, 'Receipt not found.');
    return json(toReceipt(row, true));
  }

  async function saveReceipt(request, env, id) {
    const body = await request.json().catch(() => null);
    const rc = cleanReceipt(body, HttpError);
    let current = null;
    if (id) {
      const row = await env.DB.prepare('SELECT project_id FROM receipts WHERE id = ?').bind(id).first();
      if (!row) throw new HttpError(404, 'Receipt not found.');
      current = row.project_id;
    }
    let invoiceProject = null;
    if (rc.invoiceId) {
      const inv = await env.DB.prepare('SELECT project_id FROM invoices WHERE id = ?').bind(rc.invoiceId).first();
      if (!inv) throw new HttpError(422, 'That invoice does not exist.');
      invoiceProject = inv.project_id;
    }
    const requested = body.projectId ?? (invoiceProject && !current ? invoiceProject : undefined);
    const projectId = await resolveProject(env, HttpError, requested, current, () =>
      createProject(env, { name: s(body.projectName, 200) || rc.client || rc.receiptNo, client: rc.client, date: rc.date }));

    const args = [projectId, rc.invoiceId, rc.brand, rc.receiptNo, rc.client, rc.amount, rc.date, rc.invoiceNo, rc.method, rc.raw];
    const row = id
      ? await env.DB.prepare(
        `UPDATE receipts SET project_id = ?, invoice_id = ?, brand = ?, receipt_no = ?, client = ?, amount = ?,
         receipt_date = ?, invoice_no = ?, method = ?, data = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
         WHERE id = ? RETURNING id`,
      ).bind(...args, id).first()
      : await env.DB.prepare(
        `INSERT INTO receipts (project_id, invoice_id, brand, receipt_no, client, amount, receipt_date, invoice_no, method, data)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      ).bind(...args).first();
    const res = await getReceipt(request, env, row.id);
    return id ? res : new Response(res.body, { status: 201, headers: res.headers });
  }

  async function removeReceipt(_request, env, id) {
    const { meta } = await env.DB.prepare('DELETE FROM receipts WHERE id = ?').bind(id).run();
    if (!meta.changes) throw new HttpError(404, 'Receipt not found.');
    return new Response(null, { status: 204 });
  }

  /** Everything the Excel / CSV exports need, in one request. */
  async function exportAll(_request, env) {
    const [projects, invoices, receipts] = await Promise.all([
      env.DB.prepare(`SELECT p.*, ${AGG} FROM projects p ORDER BY p.year DESC, p.month DESC, p.name COLLATE NOCASE`).all(),
      env.DB.prepare(`${INVOICE_SUMMARY} ORDER BY date, i.id`).all(),
      env.DB.prepare('SELECT * FROM receipts ORDER BY receipt_date, id').all(),
    ]);
    return json({
      projects: projects.results.map(toProject),
      invoices: invoices.results.map(toInvoiceSummary),
      receipts: receipts.results.map((r) => toReceipt(r)),
    });
  }

  return [
    ['GET', /^\/api\/admin\/projects$/, list, true],
    ['POST', /^\/api\/admin\/projects$/, create, true],
    ['GET', /^\/api\/admin\/projects\/(\d+)$/, get, true],
    ['PUT', /^\/api\/admin\/projects\/(\d+)$/, update, true],
    ['DELETE', /^\/api\/admin\/projects\/(\d+)$/, remove, true],
    ['GET', /^\/api\/admin\/receipts$/, listReceipts, true],
    ['POST', /^\/api\/admin\/receipts$/, (req, env) => saveReceipt(req, env, null), true],
    ['GET', /^\/api\/admin\/receipts\/(\d+)$/, getReceipt, true],
    ['PUT', /^\/api\/admin\/receipts\/(\d+)$/, saveReceipt, true],
    ['DELETE', /^\/api\/admin\/receipts\/(\d+)$/, removeReceipt, true],
    ['GET', /^\/api\/admin\/export$/, exportAll, true],
  ];
};
