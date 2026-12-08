import { isRecord } from "@/lib/api-response";
import { RouteError, textField } from "@/lib/session-route";

export function planStages(value: unknown) {
  if (!Array.isArray(value) || value.length < 2 || value.length > 8) {
    throw new RouteError("stages 必须包含 2–8 个阶段。");
  }
  return value.map(stage => {
    if (!isRecord(stage)) throw new RouteError("阶段必须是对象。");
    return {
      name: textField(stage.name, "阶段名称", 40),
      goal: textField(stage.goal, "阶段目标", 200),
      action: textField(stage.action, "阶段行动", 2000),
      period: textField(stage.period, "阶段周期", 60),
    };
  });
}
