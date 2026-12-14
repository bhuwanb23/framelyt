import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from "@nestjs/common";
import { auth } from "./auth";

export interface AuthedRequest {
  headers: Record<string, string | string[] | undefined>;
  user?: { id: string; email: string; name: string };
}

/** Phase 1.7.4: protects routes. Unauthenticated requests get 401 in the standard error shape. */
@Injectable()
export class AuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthedRequest>();
    const session = await auth.api.getSession({ headers: request.headers as never });
    if (!session?.user) {
      throw new UnauthorizedException("Authentication required");
    }
    request.user = session.user;
    return true;
  }
}
