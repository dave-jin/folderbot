/** 화면에 그대로 보일 말과 HTTP 상태를 함께 든 오류 */
export class DayError extends Error { constructor(public status: number, msg: string) { super(msg) } }
