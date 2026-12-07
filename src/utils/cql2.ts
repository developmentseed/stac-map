export interface QueryableFilter {
  eq?: string;
  gte?: number;
  lte?: number;
}

export type Cql2Expression =
  | { op: "="; args: [{ property: string }, string] }
  | { op: ">=" | "<="; args: [{ property: string }, number] }
  | { op: "and"; args: Cql2Expression[] };

export function buildCql2Json(
  queryables: Record<string, QueryableFilter>
): Cql2Expression | undefined {
  const clauses: Cql2Expression[] = [];
  for (const [property, filter] of Object.entries(queryables)) {
    if (filter.eq !== undefined) {
      clauses.push({ op: "=", args: [{ property }, filter.eq] });
    }
    if (filter.gte !== undefined) {
      clauses.push({ op: ">=", args: [{ property }, filter.gte] });
    }
    if (filter.lte !== undefined) {
      clauses.push({ op: "<=", args: [{ property }, filter.lte] });
    }
  }
  if (clauses.length === 0) return undefined;
  if (clauses.length === 1) return clauses[0];
  return { op: "and", args: clauses };
}

/**
 * How an API accepts property filters in item search.
 *
 * - `filter`: CQL2 (`item-search#filter` conformance class)
 * - `query`: the legacy query extension (`item-search#query`)
 * - `none`: the API declares neither
 */
export type FilterSupport = "filter" | "query" | "none";

/**
 * Reads the filter support from a landing page's `conformsTo`.
 *
 * Matches on the `#filter` and `#query` suffix, because version strings
 * differ between catalogs. CQL2 is preferred when both are declared.
 */
export function getFilterSupport(
  conformsTo: readonly string[] | undefined
): FilterSupport {
  if (!conformsTo) return "none";
  const isItemSearch = (uri: string, suffix: string) =>
    uri.endsWith(suffix) && uri.includes("item-search");
  if (conformsTo.some((uri) => isItemSearch(uri, "#filter"))) return "filter";
  if (conformsTo.some((uri) => isItemSearch(uri, "#query"))) return "query";
  return "none";
}

export type QueryExtensionValue = Record<
  string,
  { eq?: string; gte?: number; lte?: number }
>;

/** Builds the legacy query extension object (e.g. `{"eo:cloud_cover":{"lte":20}}`). */
export function buildQueryJson(
  queryables: Record<string, QueryableFilter>
): QueryExtensionValue | undefined {
  const query: QueryExtensionValue = {};
  for (const [property, filter] of Object.entries(queryables)) {
    const operators: QueryExtensionValue[string] = {};
    if (filter.eq !== undefined) operators.eq = filter.eq;
    if (filter.gte !== undefined) operators.gte = filter.gte;
    if (filter.lte !== undefined) operators.lte = filter.lte;
    if (Object.keys(operators).length > 0) query[property] = operators;
  }
  return Object.keys(query).length > 0 ? query : undefined;
}
