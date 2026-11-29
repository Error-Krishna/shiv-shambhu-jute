import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { HealthStatusResponse } from '@jute/contracts';
import { Public } from '../../common/auth/auth.decorators';
import { PrismaService } from '../../database/prisma.service';

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('live')
  @ApiOperation({ summary: 'Liveness probe' })
  @ApiResponse({ status: 200, description: 'API process is alive' })
  live(): HealthStatusResponse {
    return {
      status: 'ok',
      service: 'jute-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @ApiOperation({ summary: 'Readiness probe including PostgreSQL connectivity' })
  @ApiResponse({ status: 200, description: 'API and PostgreSQL are ready' })
  @ApiResponse({ status: 503, description: 'PostgreSQL is unreachable' })
  async ready(): Promise<HealthStatusResponse> {
    const dbUp = await this.prisma.isHealthy();
    if (!dbUp) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database readiness check failed.',
      });
    }

    return {
      status: 'ok',
      service: 'jute-api',
      timestamp: new Date().toISOString(),
      checks: {
        database: 'up',
      },
    };
  }
}
