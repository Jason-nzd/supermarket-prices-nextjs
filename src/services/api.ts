import { Product } from "@/typings";
import { LastChecked, PriceHistoryLimit, Store } from "@/lib/enums";
import { dbDocumentToProduct, ProductDocument } from "@/lib/utils";
import { buildProductsQuery } from "@/lib/db/cosmos";
import { SqlQuerySpec } from "@azure/cosmos";

export type DBFetchAllAPIOptions = {
  maxItems?: number;
  store?: Store;
  priceHistoryLimit?: PriceHistoryLimit;
  lastChecked?: LastChecked;
};

export type DBFetchByNameAPIOptions = {
  searchTerm: string;
  maxItems?: number;
  store?: Store;
  priceHistoryLimit?: PriceHistoryLimit;
  lastChecked?: LastChecked;
};

function inlineQueryParams(spec: SqlQuerySpec): string {
  let q = spec.query;
  const params = [...(spec.parameters ?? [])].sort((a, b) => b.name.length - a.name.length);
  for (const p of params) {
    const val = typeof p.value === "string" ? "'" + p.value.replace(/'/g, "''") + "'" : String(p.value);
    q = q.split(p.name).join(val);
  }
  return q;
}

// Fetch all products, with optional store selection
export async function DBFetchAllAPI(options: DBFetchAllAPIOptions = {}): Promise<Product[]> {
  const {
    maxItems = 20,
    store = Store.Any,
    priceHistoryLimit = PriceHistoryLimit.Any,
    lastChecked = LastChecked.Within3Days,
  } = options;

  const querySpec = buildProductsQuery({
    store,
    priceHistoryLimit,
    lastChecked,
  });

  return await fetchProductsUsingAPI({ query: inlineQueryParams(querySpec) }, maxItems);
}

// When running on the client-side, fetches can be made to the REST API
async function fetchProductsUsingAPI(queryObject: { query: string }, maxItems: number): Promise<Product[]> {
  const maxRetries = 10;
  const retryDelay = 1000;
  const timeout = 6000;

  let retries = 0;

  while (retries <= maxRetries) {
    try {
      // Fetch response using POST
      const apiResponse = await fetch('https://api.kiwiprice.xyz/v2/', {
        method: 'POST',
        body: JSON.stringify(queryObject),
        mode: 'cors',
        headers: {
          'Content-Type': 'application/json',
          'x-ms-max-item-count': maxItems.toString(),
        },
        redirect: 'follow',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(timeout),
      });

      // If successful, set resultingProducts to response json
      if (apiResponse.status === 200) {
        const apiJsonResponse = await apiResponse.json();
        const apiProducts: ProductDocument[] = apiJsonResponse.Documents;

        // Log to console for debugging
        console.log(`Fetched ${apiProducts.length} products from API.`);

        // Push products into array and transform from CosmosDB document format
        const resultingProducts: Product[] = apiProducts.map((document) => {
          return dbDocumentToProduct(document);
        });

        return resultingProducts;
      } else {
        // Throw error for non-200 responses
        throw new Error(`API returned status ${apiResponse.status}: ${apiResponse.statusText}`);
      }
    } catch (error) {
      console.error(`Retrying ${retries + 1}/${maxRetries}:`, error);

      // If all retries fail, rethrow the error
      if (retries === maxRetries) {
        throw error;
      }

      // Retry after a delay
      await new Promise(resolve => setTimeout(resolve, retryDelay));
      retries++;
    }
  }
  // After exhausting retries, return an empty array
  return [];
}

// Fetch products by product name, with optional store selection
export async function DBFetchByNameAPI(options: DBFetchByNameAPIOptions): Promise<Product[]> {
  const {
    searchTerm,
    maxItems = 60,
    store = Store.Any,
    priceHistoryLimit = PriceHistoryLimit.Any,
    lastChecked = LastChecked.Within7Days,
  } = options;

  const normalized = searchTerm.replace('-', ' ');
  const nameTerms = normalized.split(' ').map((t) => t.trim()).filter((t) => t.length > 0);

  const querySpec = buildProductsQuery({
    nameTerms,
    store,
    lastChecked,
    priceHistoryLimit,
  });

  return await fetchProductsUsingAPI({ query: inlineQueryParams(querySpec) }, maxItems);
}
