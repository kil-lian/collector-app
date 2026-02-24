import { Injectable, CanActivate, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

@Injectable()
export class KeycloakAuthGuard implements CanActivate {
    async canActivate(context: ExecutionContext): Promise<boolean> {
        const request = context.switchToHttp().getRequest<Request>();

        // Stub: Bypass complet de Keycloak pour faciliter les tests locaux depuis Swagger.
        // Un vrai payload JWT parserait le token d'entête.
        request['user'] = {
            keycloakId: '00000000-0000-0000-0000-000000000000',
            email: 'test@collector.com'
        };

        return true;
    }
}
