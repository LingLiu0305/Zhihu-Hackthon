type ExploreRequest = {
  goal?: unknown;
  method?: unknown;
};

export async function POST(request: Request) {
  let body: ExploreRequest;

  try {
    body = (await request.json()) as ExploreRequest;
  } catch {
    return Response.json({ error: "请求内容必须是 JSON。" }, { status: 400 });
  }

  if (typeof body.goal !== "string" || typeof body.method !== "string") {
    return Response.json(
      { error: "goal 和 method 都必须是字符串。" },
      { status: 400 },
    );
  }

  const query = encodeURIComponent(`${body.goal} ${body.method}`.trim());

  return Response.json({
    sourceMode: "sample",
    sources: [
      {
        id: "sample-zhihu-search-1",
        title: "样例发现卡：把固定番茄钟改成阅读段落后的休息点",
        url: `https://www.zhihu.com/search?type=content&q=${query}`,
        summary:
          "这是用于前后端联调的样例卡片，不代表实时检索结果。真实知乎搜索接入后会替换标题和摘要。",
      },
    ],
  });
}
