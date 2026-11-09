import { InternalError, type NotFoundError } from '../../lib/errors/http-errors.js';

/**
 * Storage of one attribute entity. `key` is whatever identifies it in the URL: a uuid for
 * brands, categories and sports, the color code for colors.
 */
export interface CatalogRepository<TView, TCreate, TUpdate> {
  list(): Promise<readonly TView[]>;
  findByKey(key: string): Promise<TView | undefined>;
  /**
   * Insert in one transaction.
   * @returns the key of the new row
   * @throws ConflictError for a taken slug or code
   * @throws UnprocessableEntityError for an invalid reference
   */
  create(input: TCreate): Promise<string>;
  /** Apply the patch in one transaction. `false` when the row does not exist. */
  update(key: string, patch: TUpdate): Promise<boolean>;
  /**
   * Hard delete, only when nothing refers to the row.
   * @returns `false` when the row does not exist
   * @throws ConflictError (`*_IN_USE`) when something still refers to it
   */
  remove(key: string): Promise<boolean>;
}

export interface CatalogCrudService<TView, TCreate, TUpdate> {
  list(): Promise<readonly TView[]>;
  get(key: string): Promise<TView>;
  create(input: TCreate): Promise<TView>;
  update(key: string, patch: TUpdate): Promise<TView>;
  remove(key: string): Promise<void>;
}

/** Create / read / update / delete on top of a repository, with the entity's own 404. */
export function createCatalogCrudService<TView, TCreate, TUpdate>(
  repository: CatalogRepository<TView, TCreate, TUpdate>,
  notFound: () => NotFoundError,
): CatalogCrudService<TView, TCreate, TUpdate> {
  async function readBack(key: string): Promise<TView> {
    const view = await repository.findByKey(key);
    if (view === undefined) {
      // The write just succeeded, so this is not a client error.
      throw new InternalError();
    }
    return view;
  }

  const service: CatalogCrudService<TView, TCreate, TUpdate> = {
    list: () => repository.list(),

    async get(key) {
      const view = await repository.findByKey(key);
      if (view === undefined) {
        throw notFound();
      }
      return view;
    },

    async create(input) {
      return readBack(await repository.create(input));
    },

    async update(key, patch) {
      if (!(await repository.update(key, patch))) {
        throw notFound();
      }
      return readBack(key);
    },

    async remove(key) {
      if (!(await repository.remove(key))) {
        throw notFound();
      }
    },
  };

  return Object.freeze(service);
}
