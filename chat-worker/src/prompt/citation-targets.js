const TARGETS = Object.freeze({
  skills: Object.freeze({
    path: "knowledge/experience/engineering-capabilities.md",
    page: "/experience/",
    target: "/experience/#capabilities"
  })
});

export function applyCitationTarget(retrieval, intent) {
  const target = Object.hasOwn(TARGETS, intent) ? TARGETS[intent] : null;
  if (!target || !Array.isArray(retrieval?.sources) || retrieval.sources.length !== 1 ||
      !Array.isArray(retrieval.chunks) || !retrieval.chunks.length) return retrieval;
  const source = retrieval.sources[0];
  const matches = (item) => item?.path === target.path &&
    (item.url === target.page || item.url === `https://mantoshkumar1.github.io${target.page}`);
  if (!matches(source) || !retrieval.chunks.every(matches)) return retrieval;
  return {
    ...retrieval,
    sources: [{ ...source, url: target.target }],
    chunks: retrieval.chunks.map((chunk) => ({ ...chunk, url: target.target }))
  };
}
