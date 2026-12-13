import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  DEFAULT_ORDER_PAGE_LIMIT,
  MAX_ORDER_PAGE_LIMIT,
} from '../application/order.repository';
import type { OrderSide } from '../domain/order-splitting.types';

export class PortfolioPositionRequestDto {
  @ApiProperty({
    example: 'AAPL',
    description: 'Ticker, trimmed and uppercased for allocation.',
  })
  @IsString()
  symbol!: string;

  @ApiProperty({
    example: '60',
    description:
      'Positive decimal percentage with up to eight fractional digits. Weights must sum to exactly 100.',
  })
  @IsString()
  weight!: string;

  @ApiPropertyOptional({
    example: '185.00',
    description:
      'Positive USD decimal string, up to 18 integer and 24 fractional digits. Omit to use the configured default price (USD 100 by default).',
  })
  @ValidateIf((_position, value: unknown) => value !== undefined)
  @IsString()
  marketPrice?: string;
}

export class CreateOrderRequestDto {
  @ApiProperty({ enum: ['BUY', 'SELL'], example: 'BUY' })
  @IsIn(['BUY', 'SELL'])
  side!: OrderSide;

  @ApiProperty({
    example: '100.00',
    description:
      'Positive USD decimal string, with up to 18 integer and two fractional digits.',
  })
  @IsString()
  amount!: string;

  @ApiProperty({ type: [PortfolioPositionRequestDto], minItems: 1 })
  @IsArray()
  @ArrayNotEmpty()
  @IsObject({ each: true })
  @ValidateNested({ each: true })
  @Type(() => PortfolioPositionRequestDto)
  portfolio!: PortfolioPositionRequestDto[];
}

function parseQueryInteger({ value }: { value: unknown }): unknown {
  return typeof value === 'string' && /^\d+$/.test(value)
    ? Number(value)
    : value;
}

export class OrderPaginationDto {
  @ApiPropertyOptional({
    type: 'integer',
    default: DEFAULT_ORDER_PAGE_LIMIT,
    minimum: 1,
    maximum: MAX_ORDER_PAGE_LIMIT,
  })
  @Transform(parseQueryInteger)
  @ValidateIf((_query, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(MAX_ORDER_PAGE_LIMIT)
  limit?: number;

  @ApiPropertyOptional({
    type: 'integer',
    default: 0,
    minimum: 0,
    maximum: Number.MAX_SAFE_INTEGER,
  })
  @Transform(parseQueryInteger)
  @ValidateIf((_query, value: unknown) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  offset?: number;
}

export class OrderIdDto {
  @ApiProperty({ format: 'uuid', description: 'The generated order UUID.' })
  @IsUUID('4')
  id!: string;
}
