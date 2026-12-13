export type SqlValue = string | number | null;

export interface SqlResultMeta {
  changes?: number;
}

export interface SqlResult<T> {
  results: T[];
  success: boolean;
  meta: SqlResultMeta;
}

export interface SqlStatement {
  bind(...values: SqlValue[]): SqlStatement;
  first<T>(): Promise<T | null>;
  run<T = Record<string, SqlValue>>(): Promise<SqlResult<T>>;
  all<T>(): Promise<SqlResult<T>>;
}

export interface SqlDatabase {
  prepare(query: string): SqlStatement;
  batch<T = Record<string, SqlValue>>(statements: SqlStatement[]): Promise<SqlResult<T>[]>;
}
