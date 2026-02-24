import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

@Injectable()
export class KeycloakAuthGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>();

    // Stub : dans un vrai env, on validerait le JWT Keycloak ici
    request['user'] = {
      keycloakId: '00000000-0000-0000-0000-000000000000',
      email: 'test@collector.com',
    };

    return true;
  }
}
