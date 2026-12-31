const rule = {
  meta: {
    type: "problem",
    schema: [
      {
        type: "object",
        properties: { allowJSDoc: { type: "boolean" } },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const allowJSDoc = context.options[0]?.allowJSDoc === true;
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang") continue;
          if (allowJSDoc && comment.type === "Block" && comment.value.startsWith("*")) continue;
          context.report({
            loc: comment.loc,
            message: "Comments are disallowed by repository policy.",
          });
        }
      },
    };
  },
};

export default {
  meta: { name: "local" },
  rules: { "no-comments": rule },
};
