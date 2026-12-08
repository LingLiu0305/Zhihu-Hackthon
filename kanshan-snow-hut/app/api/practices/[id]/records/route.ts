import { practiceOperation, type PracticeContext } from "@/lib/practice-api";

export function POST(request: Request, context: PracticeContext) {
  return practiceOperation(request, context, "records");
}
