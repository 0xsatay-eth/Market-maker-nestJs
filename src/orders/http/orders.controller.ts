import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
  Res,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiCreatedResponse,
  ApiExtraModels,
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnprocessableEntityResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { ApiErrorDto } from '../../common/http/api-error.dto';
import {
  OrderNotFoundError,
  OrdersService,
} from '../application/orders.service';
import { OrderSplittingError } from '../domain/order-splitting.types';
import {
  CreateOrderRequestDto,
  OrderIdDto,
  OrderPaginationDto,
} from './order-request.dto';
import { OrderPageResponseDto, OrderResponseDto } from './order-response.dto';

const ORDERS_PATH = '/api/v1/orders';

@ApiTags('Orders')
@ApiBadRequestResponse({
  type: ApiErrorDto,
  description: 'Invalid request, query, or identifier.',
})
@ApiInternalServerErrorResponse({
  type: ApiErrorDto,
  description: 'Unexpected server error.',
})
@Controller(ORDERS_PATH)
export class OrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Post()
  @ApiOperation({ summary: 'Generate a portfolio order instruction' })
  @ApiExtraModels(CreateOrderRequestDto)
  @ApiBody({
    schema: { $ref: getSchemaPath(CreateOrderRequestDto) },
    examples: {
      buy: {
        summary: 'Buy with a partner price and a default price',
        value: {
          side: 'BUY',
          amount: '100.00',
          portfolio: [
            { symbol: 'AAPL', weight: '60', marketPrice: '185.00' },
            { symbol: 'TSLA', weight: '40' },
          ],
        },
      },
      sell: {
        summary: 'Sell by notional at the configured default price',
        value: {
          side: 'SELL',
          amount: '50.00',
          portfolio: [{ symbol: 'AAPL', weight: '100' }],
        },
      },
    },
  })
  @ApiCreatedResponse({
    type: OrderResponseDto,
    description:
      'Generated and stored instruction with its market eligibility schedule.',
    headers: {
      Location: {
        schema: { type: 'string' },
        description: 'URI of the generated order.',
      },
    },
  })
  @ApiPayloadTooLargeResponse({
    type: ApiErrorDto,
    description: 'The JSON body exceeds the parser size limit.',
  })
  @ApiUnprocessableEntityResponse({
    type: ApiErrorDto,
    description:
      'Weights do not total 100, symbols are duplicated, or every quantity rounds to zero.',
  })
  create(
    @Body() body: CreateOrderRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): OrderResponseDto {
    try {
      const order = this.orders.create({
        side: body.side,
        totalAmount: body.amount,
        positions: body.portfolio.map(({ symbol, weight, marketPrice }) => ({
          symbol,
          allocationPercent: weight,
          marketPrice,
        })),
      });
      response.location(`${ORDERS_PATH}/${order.id}`);
      return order;
    } catch (error) {
      if (!(error instanceof OrderSplittingError)) throw error;

      const payload = { code: error.code, message: error.message };
      switch (error.code) {
        case 'INVALID_DEFAULT_PRICE':
        case 'INVALID_SHARE_PRECISION':
          throw error;
        case 'ALLOCATION_SUM_INVALID':
        case 'DUPLICATE_SYMBOL':
        case 'NO_EXECUTABLE_QUANTITY':
          throw new UnprocessableEntityException(payload);
        default:
          throw new BadRequestException(payload);
      }
    }
  }

  @Get()
  @ApiOperation({ summary: 'List generated orders with offset pagination' })
  @ApiOkResponse({ type: OrderPageResponseDto })
  list(@Query() query: OrderPaginationDto): OrderPageResponseDto {
    return this.orders.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Retrieve a generated order by ID' })
  @ApiOkResponse({ type: OrderResponseDto })
  @ApiNotFoundResponse({
    type: ApiErrorDto,
    description: 'No generated order exists for this ID.',
  })
  getById(@Param() params: OrderIdDto): OrderResponseDto {
    try {
      return this.orders.getById(params.id.toLowerCase());
    } catch (error) {
      if (!(error instanceof OrderNotFoundError)) throw error;
      throw new NotFoundException({ code: error.code, message: error.message });
    }
  }
}
