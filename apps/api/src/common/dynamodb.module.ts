import { DynamicModule, Global, Module, Provider } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { DynamoDBClient, DynamoDBClientConfig } from "@aws-sdk/client-dynamodb";
import { Table } from "dynamodb-onetable";

export const ONE_TABLE = "ONE_TABLE";
export const DDB_CLIENT = "DDB_CLIENT";

export interface OneTableModuleOptions {
  schema: any; // schema object expected by dynamodb-onetable
  tableName?: string; // optional explicit table name
  prefix?: string; // optional prefix to compose table name
  suffix?: string; // optional suffix to compose table name
  create?: boolean; // reserved if you want to call table.create() later (not used automatically)
}

@Global()
@Module({
  imports: [ConfigModule],
  providers: [],
  exports: [],
})
export class OneTableModule {
  static forRoot(options: OneTableModuleOptions): DynamicModule {
    const oneTableProvider: Provider = {
      provide: ONE_TABLE,
      useFactory: async (config: ConfigService) => {
        const isLocal = config.get<string>("IS_DDB_LOCAL") === "true";
        const region = config.get<string>("REGION") || "eu-central-1";
        const service = config.get<string>("SERVICE") || "svc";
        const stage = config.get<string>("STAGE") || "dev";

        const prefix = options.prefix ?? `${service}-${stage}-`;
        const suffix = options.suffix ?? "-table";

        const tableName = options.tableName ?? `${prefix}onetable${suffix}`;

        const clientConfig: DynamoDBClientConfig = { region };

        if (isLocal) {
          // local DynamoDB typically listens on localhost:8000
          // set fake credentials for local usage if not provided
          const endpoint = config.get<string>("DDB_LOCAL_ENDPOINT") || "http://localhost:8000";
          clientConfig.endpoint = endpoint;
          clientConfig.credentials = {
            accessKeyId: config.get<string>("AWS_ACCESS_KEY_ID") || "local",
            secretAccessKey: config.get<string>("AWS_SECRET_ACCESS_KEY") || "local",
          };
        } else {
          // allow overriding via env/AWS SDK default chain
          // nothing special required here
        }

        const client = new DynamoDBClient(clientConfig);

        // instantiate the Table with provided schema
        const table = new Table({
          client,
          name: tableName,
          schema: options.schema,
          // logger: console, // optionally enable for debugging
        });

        // Note: we do NOT auto-create the physical table here. If you want that,
        // call table.create() / table.createTables() in an explicit script or migration.
        return { table, client };
      },
      inject: [ConfigService],
    };

    const ddbClientProvider: Provider = {
      provide: DDB_CLIENT,
      useFactory: (oneTable: { table: Table; client: DynamoDBClient }) => oneTable.client,
      inject: [ONE_TABLE],
    };

    const exportedProviders = [oneTableProvider, ddbClientProvider];

    return {
      module: OneTableModule,
      providers: exportedProviders,
      exports: exportedProviders,
      imports: [ConfigModule],
    };
  }
}
