// 신고 훅 (2026-12-17). 컴포넌트는 axios를 직접 부르지 않고 이 훅과 api.ts만 쓴다.
import { useMutation } from "@tanstack/react-query";
import { createReport } from "../api";
import type { ReportItem, ReportReason, ReportTargetType } from "../types";

export function useCreateReport() {
  return useMutation({
    mutationFn: (body: {
      targetType: ReportTargetType;
      targetId: number;
      reason: ReportReason;
      detail?: string;
    }): Promise<ReportItem> => createReport(body),
  });
}
