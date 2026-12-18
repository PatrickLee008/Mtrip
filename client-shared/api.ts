/**
 * 接口通用类型:统一响应/分页(对齐后端 Result::success/page)
 */

/** 统一响应 {code,message,data,timestamp} */
export interface ApiResponse<T = unknown> {
  code: number;
  message: string;
  data: T;
  timestamp: number;
}

/** 分页数据 data={list,total,page,pageSize} */
export interface PageData<T> {
  list: T[];
  total: number;
  page: number;
  pageSize: number;
}

/** 分页请求参数 */
export interface PageParams {
  page?: number;
  pageSize?: number;
}
