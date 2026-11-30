const endpoints = [
  { method: "GET", path: "/api/health", purpose: "服务健康检查" },
  { method: "POST", path: "/api/explore", purpose: "样例知乎发现卡" },
  { method: "POST", path: "/api/adjust", purpose: "样例下一步建议" },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center px-6 py-16">
      <p className="text-sm font-medium tracking-wide text-sky-700">知乎黑客松 · 开发起点</p>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight text-slate-950">
        看山雪屋
      </h1>
      <p className="mt-4 max-w-xl text-base leading-7 text-slate-600">
        Next.js 项目已启动。当前两个业务接口返回联调样例，真实知乎搜索和大模型尚未接入。
      </p>

      <section className="mt-10" aria-labelledby="api-title">
        <h2 id="api-title" className="text-lg font-semibold text-slate-900">
          当前接口
        </h2>
        <ul className="mt-4 divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
          {endpoints.map((endpoint) => (
            <li
              key={endpoint.path}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3"
            >
              <span className="w-12 text-xs font-semibold uppercase text-sky-700">
                {endpoint.method}
              </span>
              <code className="text-sm text-slate-900">{endpoint.path}</code>
              <span className="ml-auto text-sm text-slate-500">{endpoint.purpose}</span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-slate-500">
          API 请求示例和返回字段见项目 README。
        </p>
      </section>
    </main>
  );
}
