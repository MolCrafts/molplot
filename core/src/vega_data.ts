import type { Format } from "vega";
import type { TopLevelSpec } from "vega-lite";
import type { VegaLiteSpec as Spec } from "./specs";

/** Resolve static URLs once, so redraws and saved figures use the same source rows. */
export async function materializeData(input: Spec): Promise<Spec> {
  const spec = structuredClone(input);
  const sources: Spec[] = [];
  const visit = (unit: Spec) => {
    const data = unit.data as Spec | undefined;
    if (typeof data?.url === "string") sources.push(data);
    if (Array.isArray(unit.transform)) {
      for (const transform of unit.transform) {
        const lookup = transform?.from?.data;
        if (typeof lookup?.url === "string") sources.push(lookup);
      }
    }
    for (const key of ["layer", "concat", "hconcat", "vconcat"]) {
      if (Array.isArray(unit[key])) unit[key].forEach(visit);
    }
    if (unit.spec && typeof unit.spec === "object") visit(unit.spec as Spec);
  };
  visit(spec);
  if (!sources.length) return spec;
  const [vega, { compile }] = await Promise.all([
    import("vega"),
    import("vega-lite"),
  ]);
  const compiled = compile(spec as unknown as TopLevelSpec).spec;
  const loader = vega.loader();
  const loaded = new Map<string, Promise<string>>();
  await Promise.all(
    sources.map(async (source) => {
      const url = source.url as string;
      let content = loaded.get(url);
      if (!content) {
        content = loader.load(url);
        loaded.set(url, content);
      }
      const authored = source.format as Spec | undefined;
      const compiledSource = compiled.data?.find(
        (entry) => "url" in entry && entry.url === url,
      );
      const format = {
        ...(compiledSource && "format" in compiledSource
          ? compiledSource.format
          : {}),
        ...authored,
      };
      // Vega-Lite owns field parsing in its transforms; decode only the transport format here.
      const { parse, ...transport } = format as Spec;
      source.values = vega.read(await content, transport as Format);
      delete source.url;
      if (parse !== undefined) source.format = { parse };
      else delete source.format;
    }),
  );
  return spec;
}
