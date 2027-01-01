import { AppError } from './domain.ts';

export function requireDatabaseUrl(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new AppError('Web 服务未配置 DATABASE_URL。请停止当前开发服务后，使用 npm run local:dev 启动本地版本。', 503, 'DB_NOT_CONFIGURED');
  }
  try {
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol)) throw new Error();
  } catch {
    throw new AppError('DATABASE_URL 格式无效，需要有效的 PostgreSQL 连接地址。请在本地检查配置，勿分享连接串。', 503, 'DB_INVALID_CONFIGURATION');
  }
  return value;
}

// Map only stable codes; never include the original exception, SQL or connection URL.
export function databaseFailure(error: unknown): AppError | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const code = error.code;
  if (code === '28P01' || code === '28000') return new AppError('数据库认证失败。请检查数据库用户/凭证；这不是网页登录账号或密码错误。', 503, 'DB_AUTHENTICATION_FAILED');
  if (code === '3D000') return new AppError('配置指定的数据库不存在，请检查本地数据库名称。', 503, 'DB_DATABASE_NOT_FOUND');
  if (code === '42P01' || code === '3F000') return new AppError('数据库尚未初始化或连接了错误的数据库。请确认连接后执行 npm run local:db:migrate。', 503, 'DB_SCHEMA_MISSING');
  if (typeof code === 'string' && ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', '57P03', '53300', '53400', '57014'].includes(code)) return new AppError('Web 服务无法连接数据库或查询超时。请检查数据库状态，以及 Web 进程的连接配置。', 503, 'DB_UNAVAILABLE');
  return null;
}
