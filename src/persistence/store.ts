export type PersistenceStore = {
  get(key: string): unknown;
  update(key: string, value: unknown): Thenable<void>;
};
