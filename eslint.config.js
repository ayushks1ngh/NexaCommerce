import tseslint from "typescript-eslint";

export default tseslint.config({ ignores: ["**/dist"] }, ...tseslint.configs.recommended, {
  // `const { secret, ...rest }` is how a field is left out.
  rules: { "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }] },
});
