// Minimal MongoDB-like in-memory stand-in for isolated auth tests.
// NOT a real MongoDB: use mongodb-memory-server or a live Atlas connection for real DB integration tests.

type Doc = Record<string, any> & { _id: string };

class MockCollection {
  docs: Doc[] = [];
  uniqueIndexes: string[][] = [];
  constructor(public name: string) {}
  createIndex(keys: Record<string, number>, options: Record<string, any> = {}) {
    if (options.unique) this.uniqueIndexes.push(Object.keys(keys));
    return Promise.resolve('ok');
  }

  async insertOne(doc: Record<string, any>) {
    const _id = doc._id || Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
    if (doc._id && this.docs.some((existing) => String(existing._id) === String(_id))) {
      throw Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
    }
    for (const fields of this.uniqueIndexes) {
      const keyOf = (candidate: Record<string, any>) => fields.map((f) => String(candidate[f])).join('|');
      if (this.docs.some((existing) => keyOf(existing) === keyOf({ ...doc, _id }))) {
        throw Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });
      }
    }
    this.docs.push({ ...doc, _id });
    return { insertedId: _id };
  }

  async findOne(filter: Record<string, any>) {
    const docs = this.docs.filter((d) => matches(d, filter));
    return docs.find((d) => !d.deletedAt) || docs[0] || null;
  }

  async updateOne(filter: Record<string, any>, update: Record<string, any>) {
    const docs = this.docs.filter((d) => matches(d, filter));
    const doc = docs.find((d) => !d.deletedAt) || docs[0];
    if (!doc) return { matchedCount: 0, modifiedCount: 0 };
    applyUpdate(doc, update);
    return { matchedCount: 1, modifiedCount: 1 };
  }

  async updateMany(filter: Record<string, any>, update: Record<string, any>) {
    let count = 0;
    for (const doc of this.docs) {
      if (matches(doc, filter)) { applyUpdate(doc, update); count++; }
    }
    return { modifiedCount: count };
  }

  async countDocuments(filter: Record<string, any> = {}) {
    return this.docs.filter((d) => matches(d, filter)).length;
  }

  // Aggregation-pipeline update used by the integration rate limiter.
  async findOneAndUpdate(filter: Record<string, any>, pipeline: Array<Record<string, any>>, options: Record<string, any> = {}) {
    const D = String.fromCharCode(36);
    let doc = this.docs.find((d) => matches(d, filter));
    if (!doc && options.upsert) {
      doc = { ...(filter as Record<string, any>) } as Doc;
      this.docs.push(doc);
    }
    if (!doc) return null;
    const stage = pipeline.find((s) => s && typeof s === 'object' && (D + 'set') in s) as Record<string, any> | undefined;
    if (stage) {
      const resolved: Record<string, any> = {};
      for (const [key, expr] of Object.entries(stage[D + 'set'])) {
        resolved[key] = evaluate(expr, doc);
      }
      Object.assign(doc, resolved);
    }
    return options.returnDocument === 'after' ? doc : { ...doc };
  }

  find(filter: Record<string, any> = {}) {
    const matched = () => this.docs.filter((d) => matches(d, filter));
    const cursor: any = {
      _sort: null as Record<string, number> | null,
      _skip: 0,
      _limit: 0,
      sort(spec: Record<string, number>) { this._sort = spec; return this; },
      skip(n: number) { this._skip = n; return this; },
      limit(n: number) { this._limit = n; return this; },
      async toArray() {
        let items = matched();
        if (this._sort) {
          const entries = Object.entries(this._sort);
          items = [...items].sort((a, b) => {
            for (const [key, dir] of entries) {
              const av = a[key]; const bv = b[key];
              if (av === bv) continue;
              const cmp = av > bv ? 1 : av < bv ? -1 : 0;
              return (dir as number) === -1 ? -cmp : cmp;
            }
            return 0;
          });
        }
        if (this._skip) items = items.slice(this._skip);
        if (this._limit) items = items.slice(0, this._limit);
        return items;
      },
    };
    return cursor;
  }

  aggregate(pipeline: Array<Record<string, any>>): MockAggregationCursor {
    const D = String.fromCharCode(36);
    let items: Array<Record<string, any>> = [...this.docs];
    for (const stage of pipeline) {
      if ((D + 'match') in stage) {
        items = items.filter((d) => matches(d, stage[D + 'match']));
      }
      if ((D + 'group') in stage) {
        const groupSpec = stage[D + 'group'];
        const idExpr = groupSpec[D + 'id'] ?? groupSpec['_id'];
        const groups = new Map<string, Record<string, any>>();
        for (const doc of items) {
          const groupId = resolveExpr(idExpr, doc);
          const key = groupId === undefined || groupId === null ? 'null' : JSON.stringify(groupId);
          if (!groups.has(key)) {
            const fresh: Record<string, any> = { _id: groupId };
            for (const field of Object.keys(groupSpec)) if (field !== '_id' && field !== D + 'id') fresh[field] = 0;
            groups.set(key, fresh);
          }
          const group = groups.get(key)!;
          for (const [field, spec] of Object.entries(groupSpec)) {
            if (field === '_id' || field === D + 'id') continue;
            const sumExpr = spec && typeof spec === 'object' ? (spec as Record<string, any>)[D + 'sum'] : undefined;
            if (sumExpr !== undefined) group[field] += Number(resolveExpr(sumExpr, doc)) || 0;
          }
        }
        items = [...groups.values()];
      }
      if ((D + 'sort') in stage) {
        const entries = Object.entries(stage[D + 'sort']);
        items = [...items].sort((a, b) => {
          for (const [key, dir] of entries) {
            const av = a[key]; const bv = b[key];
            if (av === bv) continue;
            const cmp = av > bv ? 1 : av < bv ? -1 : 0;
            return (dir as number) === -1 ? -cmp : cmp;
          }
          return 0;
        });
      }
    }
    return new MockAggregationCursor(items);
  }
}
class MockAggregationCursor {
  constructor(private readonly items: Array<Record<string, any>>) {}
  async toArray(): Promise<Array<Record<string, any>>> {
    return [...this.items];
  }
  [Symbol.asyncIterator]() {
    let index = 0;
    const items = this.items;
    return {
      async next(): Promise<IteratorResult<Record<string, any>>> {
        return index < items.length
          ? { done: false, value: items[index++] }
          : { done: true, value: undefined };
      },
    };
  }
}
function resolveExpr(expr: any, doc: Doc): any {
  const D = String.fromCharCode(36);
  if (typeof expr === 'string' && expr.startsWith(D)) {
    const field = expr.substring(1);
    return doc[field];
  }
  if (expr && typeof expr === 'object' && !Array.isArray(expr)) {
    if ((D + 'dateToString') in expr) {
      const spec = expr[D + 'dateToString'];
      const dateValue = resolveExpr(spec.date, doc);
      if (!(dateValue instanceof Date)) return null;
      const format = spec.format || '%Y-%m-%dT%H:%M:%S.%LZ';
      const year = dateValue.getFullYear();
      const month = String(dateValue.getMonth() + 1).padStart(2, '0');
      const day = String(dateValue.getDate()).padStart(2, '0');
      return format.replace('%Y', String(year)).replace('%m', month).replace('%d', day);
    }
    if ((D + 'ifNull') in expr) {
      const [value, fallback] = expr[D + 'ifNull'];
      const resolved = resolveExpr(value, doc);
      return resolved === undefined || resolved === null ? resolveExpr(fallback, doc) : resolved;
    }
    const result: Record<string, any> = {};
    for (const [key, value] of Object.entries(expr)) {
      result[key] = resolveExpr(value, doc);
    }
    return result;
  }
  return expr;
}
function evaluate(expr: any, doc: Doc): any {
  const D = String.fromCharCode(36);
  if (expr && typeof expr === 'object' && !Array.isArray(expr)) {
    if ((D + 'cond') in expr) {
      const [cond, thenVal, elseVal] = expr[D + 'cond'];
      return evaluateCond(cond, doc) ? evaluate(thenVal, doc) : evaluate(elseVal, doc);
    }
    if ((D + 'add') in expr) return (expr[D + 'add'] as any[]).reduce((sum: number, part: any) => sum + (evaluate(part, doc) as number), 0);
    if ((D + 'ifNull') in expr) {
      const [value, fallback] = expr[D + 'ifNull'];
      const resolved = evaluate(value, doc);
      return resolved === undefined || resolved === null ? evaluate(fallback, doc) : resolved;
    }
  }
  return expr;
}
function evaluateCond(cond: any, doc: Doc): boolean {
  const D = String.fromCharCode(36);
  if (cond && typeof cond === 'object' && !Array.isArray(cond)) {
    if ((D + 'lte') in cond) {
      const [a, b] = cond[D + 'lte'];
      return (evaluate(a, doc) as any) <= (evaluate(b, doc) as any);
    }
  }
  return Boolean(evaluate(cond, doc));
}


function matches(doc: Doc, filter: Record<string, any>): boolean {
  if (filter.$and && !filter.$and.every((sub: Record<string, any>) => matches(doc, sub))) return false;
  if (filter.$or && !filter.$or.some((sub: Record<string, any>) => matches(doc, sub))) return false;
  for (const [key, value] of Object.entries(filter)) {
    if (key === '$and' || key === '$or') continue;
    if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && !(value instanceof RegExp)
      && Object.keys(value).some((op) => op.startsWith('$'))) {
      // Every operator in the object must hold (e.g. { $exists: true, $ne: null }).
      for (const [op, operand] of Object.entries(value)) {
        if (op === '$gt') { if (!(new Date(doc[key]) > new Date(operand as any))) return false; }
        else if (op === '$gte') { if (!(new Date(doc[key]) >= new Date(operand as any))) return false; }
        else if (op === '$lt') { if (!(new Date(doc[key]) < new Date(operand as any))) return false; }
        else if (op === '$lte') {
          if (operand && typeof operand === 'object' && '$literal' in (operand as any)) continue;
          if (!(new Date(doc[key]) <= new Date(operand as any))) return false;
        }
        else if (op === '$exists') { const has = Object.prototype.hasOwnProperty.call(doc, key); if (operand !== has) return false; }
        else if (op === '$in') {
          const candidates: any[] = operand as any[];
          if (doc[key] === null || doc[key] === undefined) { if (!candidates.includes(null)) return false; }
          else if (!candidates.some((candidate: any) => valuesEqual(doc[key], candidate))) return false;
        }
        else if (op === '$nin') {
          const candidates: any[] = operand as any[];
          if (candidates.some((candidate: any) => valuesEqual(doc[key], candidate))) return false;
        }
        else if (op === '$ne') { if (valuesEqual(doc[key], operand)) return false; }
      }
      continue;
    }
    if (key === '_id') { if (String(doc._id) !== String(value)) return false; continue; }
    if (!valuesEqual(doc[key], value)) return false;
  }
  return true;
}

function valuesEqual(left: any, right: any): boolean {
  if (left === right) return true;
  if (left instanceof RegExp || right instanceof RegExp) return left instanceof RegExp && right instanceof RegExp ? String(left) === String(right) : (right instanceof RegExp ? right.test(String(left)) : false);
  if (left && right && typeof left === 'object' && typeof right === 'object') return String(left) === String(right);
  if (left && right && (typeof left === 'object' || typeof right === 'object')) return String(left) === String(right);
  return false;
}
function applyUpdate(doc: Doc, update: Record<string, any>) {
  if (update.$set) Object.assign(doc, update.$set);
  if (update.$push) {
    for (const [key, value] of Object.entries(update.$push)) {
      if (!Array.isArray(doc[key])) doc[key] = [];
      doc[key].push(value);
    }
  }
}
export class MockDb {
  collections = new Map<string, MockCollection>();
  collection(name: string): MockCollection {
    if (!this.collections.has(name)) this.collections.set(name, new MockCollection(name));
    return this.collections.get(name)!;
  }
  async command() { return { ok: 1 }; }
}
