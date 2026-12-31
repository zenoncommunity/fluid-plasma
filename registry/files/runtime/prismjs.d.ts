/**
 * prismjs ships one root type declaration; its per-language submodules
 * (imported for lazy loading) and the core-only entry point have none.
 */
declare module "prismjs/components/*.js" {
  const value: unknown;
  export default value;
}
