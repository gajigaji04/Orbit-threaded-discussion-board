// 서비스 계층에서 던지는 업무 오류. 에러 핸들러가 { error, code } 형태로 응답한다.
// code는 새로 추가한 오류에만 붙인다 (기존 오류 응답 { error }는 그대로 유지, docs/13 D5).
export class AppError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
