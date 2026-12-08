import { practiceOperation, type PracticeContext } from "@/lib/practice-api";

export function PATCH(request: Request, context: PracticeContext) {
  return practiceOperation(request, context, "update");
}

export function DELETE(request: Request, context: PracticeContext) {
  return practiceOperation(request, context, "delete");
}
