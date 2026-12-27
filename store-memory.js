import { AppError } from "./rules.js";
import { toBase64 } from "./crypto.js";

const UNIQUE = {
  users: [["username"]],
  sessions: [["token_hash"]],
  board_pins: [["board_id", "pin_id"]],
  likes: [["user_id", "pin_id"]],
};

const copy = (value) => JSON.parse(JSON.stringify(value));

const matchEq = (row, where = {}) => Object.keys(where).every((key) => row[key] === where[key]);

const matchIn = (row, inWhere = {}) =>
  Object.keys(inWhere).every((key) => inWhere[key].includes(row[key]));

const matchSearch = (row, search) => {
  if (!search || !search.term) return true;
  const term = search.term.toLowerCase();
  return search.cols.some((col) => String(row[col] ?? "").toLowerCase().includes(term));
};

export function createMemoryStore(snapshot = null) {
  let tables = snapshot ? copy(snapshot) : {};

  const rows = (name) => {
    if (!Array.isArray(tables[name])) tables[name] = [];
    return tables[name];
  };

  return {
    kind: "memory",

    async select(name, query = {}) {
      let list = rows(name).filter(
        (row) => matchEq(row, query.where) && matchIn(row, query.inWhere) && matchSearch(row, query.search),
      );
      if (query.order) {
        const { col, desc } = query.order;
        list = list.slice().sort((a, b) => {
          const x = a[col] ?? "";
          const y = b[col] ?? "";
          if (x === y) return 0;
          return (x < y ? -1 : 1) * (desc ? -1 : 1);
        });
      }
      if (query.limit) list = list.slice(0, query.limit);
      return copy(list);
    },

    async insert(name, row) {
      const list = rows(name);
      for (const keys of UNIQUE[name] || []) {
        if (list.some((item) => keys.every((key) => item[key] === row[key]))) {
          throw new AppError(409, "CONFLICT", "Data sudah ada.");
        }
      }
      const stored = copy(row);
      list.push(stored);
      return copy(stored);
    },

    async update(name, where, patch) {
      const updated = [];
      for (const row of rows(name)) {
        if (matchEq(row, where)) {
          Object.assign(row, copy(patch));
          updated.push(copy(row));
        }
      }
      return updated;
    },

    async remove(name, where) {
      if (!where || !Object.keys(where).length) {
        throw new AppError(500, "INTERNAL", "Penghapusan tanpa filter ditolak.");
      }
      const list = rows(name);
      const keep = list.filter((row) => !matchEq(row, where));
      tables[name] = keep;
      return list.length - keep.length;
    },

    snapshot() {
      return copy(tables);
    },
  };
}

export function createMemoryStorage() {
  return {
    async put(_path, bytes, mime) {
      return `data:${mime};base64,${toBase64(bytes)}`;
    },
    async putStream(_path, stream, mime) {
      const parts = [];
      let total = 0;
      for await (const chunk of stream) {
        parts.push(chunk);
        total += chunk.byteLength;
      }
      const bytes = new Uint8Array(total);
      let offset = 0;
      for (const part of parts) {
        bytes.set(part, offset);
        offset += part.byteLength;
      }
      return `data:${mime};base64,${toBase64(bytes)}`;
    },
    async remove() {
      return 0;
    },
  };
}
