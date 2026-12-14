import "reflect-metadata";
import { RequestMethod } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule, DocumentBuilder } from "@nestjs/swagger";
import { AppModule } from "./app.module";
import { ApiExceptionFilter } from "./common/api-exception.filter";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api/v1", { exclude: [{ path: "auth", method: RequestMethod.ALL }] });
  app.enableCors();
  app.useGlobalFilters(new ApiExceptionFilter());
  const swaggerConfig = new DocumentBuilder()
    .setTitle("Framelyt API")
    .setDescription("Framelyt PM backend API (Stage 1 foundation)")
    .setVersion("1.0")
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup("api/docs", app, document);
  const port = Number(process.env.API_PORT ?? 4000);
  await app.listen(port);
  console.log(`[api] Framelyt API listening on http://localhost:${port}/api/v1`);
}
void bootstrap();
