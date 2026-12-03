import { NextFunction, Request, Response } from "express";
import { ZodType } from "zod";

// 검증 단계를 순서대로 적용한다. 첫 번째 실패의 메시지를 400으로 반환한다.
// req.body는 바꾸지 않는다 (Zod의 출력은 필드를 제거할 수 있으므로, 컨트롤러는 원본 값을 쓴다).
export function validateBody(...stages: ZodType[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const body = req.body ?? {};
    for (const stage of stages) {
      const result = stage.safeParse(body);
      if (!result.success) {
        res.status(400).json({ error: result.error.issues[0].message });
        return;
      }
    }
    next();
  };
}
