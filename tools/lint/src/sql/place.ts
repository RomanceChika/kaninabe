/** The folder of the module that makes SQL. */
export const SQL_FOLDER = "compiler/emit/src/sql/";

/** Whether a file is the one at `place`, or in the folder `place` when that ends in `/`, wherever the root of the repository is. */
export const isIn = (file: string, place: string): boolean => {
  const at = `/${file.replaceAll("\\", "/")}`;
  return place.endsWith("/") ? at.includes(`/${place}`) : at.endsWith(`/${place}`);
};
