import {
  Container,
  CosmosClient,
  FeedOptions,
  FeedResponse,
  ItemResponse,
  SqlParameter,
  SqlQuerySpec,
} from '@azure/cosmos';
import { Product } from "@/typings";
import {
  dbDocumentToProduct,
  ProductDocument,
} from "@/lib/utils";
import { LastChecked, OrderByMode, PriceHistoryLimit, Store } from "@/lib/enums";
import { demoProducts } from '../demo-products';

// CosmosDB Env Variables
const COSMOS_CONSTRING = process.env.COSMOS_CONSTRING;
const COSMOS_DBNAME = process.env.COSMOS_DBNAME;
const COSMOS_CONTAINER = process.env.COSMOS_CONTAINER;

// CosmosDB Singletons
let cosmosClient: CosmosClient;
let container: Container;

// Establish CosmosDB connection - returns true if successfully connected
export async function connectToCosmosDB(): Promise<boolean> {
  // If already connected we can return here
  if (container != null) return true;

  // Check for any connection string stored in .env
  if (!COSMOS_CONSTRING) {
    console.log('Azure CosmosDB Connection string not found');
    return false;
  }

  // Try to connect to CosmosDB using connection string
  try {
    cosmosClient = new CosmosClient(COSMOS_CONSTRING);

    // Connect to database & container
    const database = await cosmosClient.database(COSMOS_DBNAME!);
    container = await database.container(COSMOS_CONTAINER!);

    return true;
  } catch {
    console.log(
      'Invalid CosmosDB connection string, Database name, or Container name\n' +
      'Check env variables for:\n' +
      '\tCOSMOS_CONSTRING=<your CosmoDB read connection string>\n' +
      '\tCOSMOS_DBNAME=<your-database-name>\n' +
      '\tCOSMOS_CONTAINER=<your-container-name>\n'
    );
    return false;
  }
}

// Takes an SDK querySpec and performs the actual CosmosDB lookup
async function fetchProductsUsingSDK<T extends Product | ProductDocument = Product>(
  querySpec: SqlQuerySpec,
  maxItems: number
): Promise<T[]> {
  const resultingProducts: T[] = [];

  if (await connectToCosmosDB()) {
    // Access CosmosDB directly using the SDK
    try {
      const options: FeedOptions = {
        maxItemCount: maxItems,
      };

      const dbResponse: FeedResponse<ProductDocument> = await container.items
        .query(querySpec, options)
        .fetchNext();

      if (dbResponse.resources !== undefined) {
        dbResponse.resources.map((document) => {
          resultingProducts.push(dbDocumentToProduct(document) as unknown as T);
        });
      }
    } catch (error) {
      console.log('Error on fetchProductsUsingSDK()\n' + error);
    }
  } else return demoProducts as unknown as T[];

  return resultingProducts;
}

// Get a specific product using id, optional partition key
export async function DBGetProduct(id: string, partitionKey?: string): Promise<Product> {
  if (await connectToCosmosDB()) {
    let response: ItemResponse<Product>;
    try {
      if (partitionKey) response = await container.item(id, partitionKey).read();
      else response = await container.item(id).read();

      if (response.statusCode === 200) return response.resource as Product;
    } catch {
      return Promise.reject();
    }
  }
  return Promise.reject();
}

export type ProductQueryOptions = {
  // Selectors (optional). nameContains is a single term/phrase; nameTerms are ANDed per term.
  nameContains?: string;
  nameTerms?: string[];
  category?: string;
  categoryIsArray?: boolean; // old schema: category stored as array

  // Filters
  store?: Store;
  priceHistoryLimit?: PriceHistoryLimit;
  lastChecked?: LastChecked;
  orderBy?: OrderByMode;
};

export type DBFetchProductsOptions = ProductQueryOptions & {
  maxItems?: number;
};

function getStoreCondition(store: Store): string {
  switch (store) {
    case Store.Countdown:
      return "p.sourceSite = 'countdown.co.nz'";
    case Store.Paknsave:
      return "p.sourceSite = 'paknsave.co.nz'";
    case Store.Warehouse:
      return "p.sourceSite = 'thewarehouse.co.nz'";
    case Store.NewWorld:
      return "p.sourceSite = 'newworld.co.nz'";
    case Store.Any:
    default:
      return '';
  }
}

function getPriceHistoryCondition(limit: PriceHistoryLimit): string {
  switch (limit) {
    case PriceHistoryLimit.TwoOrMore:
      return 'ARRAY_LENGTH(p.priceHistory)>=2';
    case PriceHistoryLimit.FourOrMore:
      return 'ARRAY_LENGTH(p.priceHistory)>=4';
    case PriceHistoryLimit.Any:
    default:
      return '';
  }
}

function getLastCheckedCondition(lastChecked: LastChecked): string {
  const todayModified = new Date();
  switch (lastChecked) {
    case LastChecked.Within3Days:
      todayModified.setDate(todayModified.getDate() - 3);
      break;
    case LastChecked.Within7Days:
      todayModified.setDate(todayModified.getDate() - 7);
      break;
    case LastChecked.Within30Days:
      todayModified.setDate(todayModified.getDate() - 30);
      break;
    case LastChecked.Any:
    default:
      return '';
  }

  // Remove time portion for better query/cache stability, e.g. '2023-04-02'
  const dateOnly = todayModified.toISOString().split('T')[0];
  return "p.lastChecked > '" + dateOnly + "'";
}

function getOrderByClause(orderBy: OrderByMode): string {
  switch (orderBy) {
    case OrderByMode.Latest:
      return ' ORDER BY p.lastChecked DESC';
    case OrderByMode.Oldest:
      return ' ORDER BY p.lastChecked';
    case OrderByMode.Name:
      return ' ORDER BY p.name';
    case OrderByMode.None:
    default:
      return '';
  }
}

// Build a Cosmos SQL query for products. Exported for reuse by the REST API layer.
export function buildProductsQuery(options: ProductQueryOptions = {}): SqlQuerySpec {
  const {
    nameContains,
    nameTerms,
    category,
    categoryIsArray = false,
    store = Store.Any,
    priceHistoryLimit = PriceHistoryLimit.Any,
    lastChecked = LastChecked.Within30Days,
    orderBy = OrderByMode.None,
  } = options;

  const conditions: string[] = [];
  const parameters: SqlParameter[] = [];

  if (category !== undefined && category !== '') {
    if (categoryIsArray) {
      conditions.push('ARRAY_CONTAINS(p.category, @category)');
    } else {
      conditions.push('p.category = @category');
    }
    parameters.push({ name: '@category', value: category });
  }

  if (nameTerms && nameTerms.length > 0) {
    const cleanedTerms = nameTerms
      .map((t) => t.replace('-', ' ').trim())
      .filter((t) => t.length > 0);
    cleanedTerms.forEach((term, i) => {
      const paramName = `@name${i}`;
      conditions.push(`CONTAINS(p.name, ${paramName}, true)`);
      parameters.push({ name: paramName, value: term });
    });
  } else if (nameContains !== undefined && nameContains !== '') {
    const normalized = nameContains.replace('-', ' ');
    conditions.push('CONTAINS(p.name, @name, true)');
    parameters.push({ name: '@name', value: normalized });
  }

  const storeCondition = getStoreCondition(store);
  if (storeCondition) conditions.push(storeCondition);

  const lastCheckedCondition = getLastCheckedCondition(lastChecked);
  if (lastCheckedCondition) conditions.push(lastCheckedCondition);

  const priceHistoryCondition = getPriceHistoryCondition(priceHistoryLimit);
  if (priceHistoryCondition) conditions.push(priceHistoryCondition);

  let query = 'SELECT * FROM products p';
  if (conditions.length > 0) {
    query += ' WHERE ' + conditions.join(' AND ');
  }
  query += getOrderByClause(orderBy);

  const spec: SqlQuerySpec = { query };
  if (parameters.length > 0) spec.parameters = parameters;
  return spec;
}

// Fetch products with optional named parameters (order-independent, all optional).
export async function DBFetchProducts(options: DBFetchProductsOptions = {}): Promise<Product[]> {
  const { maxItems = 20, ...queryOptions } = options;
  const querySpec = buildProductsQuery(queryOptions);
  return await fetchProductsUsingSDK(querySpec, maxItems);
}

// Fetch the most recent date from the database
export async function DBGetMostRecentDate(): Promise<string> {
  const querySpec: SqlQuerySpec = {
    query: 'SELECT * FROM products p ORDER BY p.lastChecked DESC',
  };

  if (await connectToCosmosDB()) {
    try {
      const dbResponse: FeedResponse<Product> = await container.items
        .query(querySpec, { maxItemCount: 1 })
        .fetchNext();

      if (dbResponse.resources !== undefined) {
        return dbResponse.resources[0].lastChecked;
      }
    } catch (error) {
      console.log('Error on DBMostRecentDate()\n' + error);
    }
  }
  return '';
}
