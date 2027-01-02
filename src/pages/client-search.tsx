import { useEffect, useState, useRef } from "react";
import ProductsGrid from "@/components/features/products/ProductGrid";
import { Product } from "@/typings";
import { LastChecked, PriceHistoryLimit, Store } from "@/lib/enums";
import { sortProductsByUnitPrice } from "@/lib/utils";
import { useRouter } from "next/router";
import startCase from "lodash/startCase";
import { DBFetchByNameAPI } from "@/services/api";
import { DBGetMostRecentDate } from "@/lib/db/cosmos";
import StandardPageLayout from "@/components/layout/StandardPageLayout";

interface Props {
  lastChecked: string;
}

const maxProductsToSearch = 40;

const loadingMessages = [
  "Waking up our price-hunting kiwis...",
  "Digging through the aisles...",
  "Comparing prices so you don't have to...",
  "Asking the deli counter for the freshest deals...",
  "Crunching the numbers on every last bargain...",
  "Polishing up those savings just for you...",
];
const messageIntervalMs = 2000;

const ClientSearch = ({ lastChecked }: Props) => {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [outOfStockProducts, setOutOfStockProducts] = useState<Product[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>();
  const [loadingMsgIndex, setLoadingMsgIndex] = useState(0);
  const [showMessages, setShowMessages] = useState(false);
  const timersRef = useRef<{
    delay: ReturnType<typeof setTimeout> | null;
    interval: ReturnType<typeof setInterval> | null;
  }>({ delay: null, interval: null });

  if (router.query.query !== searchTerm)
    setSearchTerm(router.query.query as string);

  const clearLoadingTimers = () => {
    if (timersRef.current.delay) clearTimeout(timersRef.current.delay);
    if (timersRef.current.interval) clearInterval(timersRef.current.interval);
  };

  const startLoadingMessages = () => {
    setLoadingMsgIndex(0);
    setShowMessages(false);
    clearLoadingTimers();
    timersRef.current.delay = setTimeout(() => {
      setShowMessages(true);
    }, messageIntervalMs);
    timersRef.current.interval = setInterval(() => {
      setLoadingMsgIndex((prev) =>
        prev < loadingMessages.length - 1 ? prev + 1 : prev,
      );
    }, messageIntervalMs);
  };

  const stopLoadingMessages = () => {
    clearLoadingTimers();
    setShowMessages(false);
    setLoadingMsgIndex(0);
  };

  useEffect(() => {
    (async () => {
      if (searchTerm) {
        // setIsLoading(true) will show loading spinner
        setIsLoading(true);
        startLoadingMessages();

        try {
          // Fetch all products matching search that have been checked within 7 days
          console.log(`Fetching in-stock products matching "${searchTerm}"...`);
          const currentProducts = await DBFetchByNameAPI({
            searchTerm,
            maxItems: maxProductsToSearch,
            store: Store.Any,
            priceHistoryLimit: PriceHistoryLimit.Any,
            lastChecked: LastChecked.Within30Days,
          });

          // Clear out of stock products array every search
          setOutOfStockProducts([]);

          // If in-stock product search produced few results, supplement with out-of-stock search
          if (currentProducts.length < 20) {
            console.log(
              `Only found ${currentProducts.length} in-stock products for ${searchTerm}, supplementing with out-of-stock products.`,
            );
            let oldProducts = await DBFetchByNameAPI({
              searchTerm,
              maxItems: maxProductsToSearch,
              store: Store.Any,
              priceHistoryLimit: PriceHistoryLimit.Any,
              lastChecked: LastChecked.Any,
            });

            // Filter to only show old products as a separate results section
            oldProducts = oldProducts.filter((potentialOldProduct) => {
              const daysSinceLastChecked =
                (Date.now() -
                  new Date(potentialOldProduct.lastChecked).getTime()) /
                1000 /
                60 /
                60 /
                24;
              return daysSinceLastChecked > 7;
            });

            // Sort out of stock products by unit price, and set react state
            setOutOfStockProducts(sortProductsByUnitPrice(oldProducts));
          }

          // Sort in-stock products by unit price, and set react state
          setProducts(sortProductsByUnitPrice(currentProducts));

          // Disable loading spinner animation and reveal search results
          setIsLoading(false);
          stopLoadingMessages();
        } catch (error) {
          // Todo: add more error handling
          console.error(error);
          setIsLoading(false);
          stopLoadingMessages();
        }
      }
    })();

    return () => {
      stopLoadingMessages();
    };
  }, [searchTerm]);

  return (
    <StandardPageLayout lastUpdatedDate={lastChecked}>
      <div className="min-h-[calc(100vh-17.8em)]">
        {/* Page Title */}
        <div className="grid-title">
          {!isLoading && products.length >= 1 && (
            <div>
              <div className="grid-title">
                {products.length}
                {products.length >= 40 ? "+" : ""} products found for `
                {startCase(searchTerm)}`
              </div>
              <div className="text-sm">Sorted by unit price</div>
            </div>
          )}
          {!isLoading && products.length < 1 && (
            <span>
              No in-stock results found for `{startCase(searchTerm)}.`
            </span>
          )}
          {isLoading && (
            <>
              <div className="grid-title">
                Searching for {startCase(searchTerm)}...
              </div>
              <div className="mt-3 text-center text-gray-500 min-h-[1.5em] transition-opacity duration-300">
                {showMessages && loadingMessages[loadingMsgIndex]}
              </div>

              {/* Loading Spinner Icon */}
              <div className="w-fit mx-auto p-8">
                <svg
                  aria-hidden="true"
                  className="w-12 h-12 text-center mr-2 text-gray-200 animate-spin dark:text-gray-600 fill-green-600"
                  viewBox="0 0 100 101"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="M100 50.5908C100 78.2051 77.6142 100.591 50 100.591C22.3858 100.591 0 78.2051 0 50.5908C0 22.9766 22.3858 0.59082 50 0.59082C77.6142 0.59082 100 22.9766 100 50.5908ZM9.08144 50.5908C9.08144 73.1895 27.4013 91.5094 50 91.5094C72.5987 91.5094 90.9186 73.1895 90.9186 50.5908C90.9186 27.9921 72.5987 9.67226 50 9.67226C27.4013 9.67226 9.08144 27.9921 9.08144 50.5908Z"
                    fill="currentColor"
                  />
                  <path
                    d="M93.9676 39.0409C96.393 38.4038 97.8624 35.9116 97.0079 33.5539C95.2932 28.8227 92.871 24.3692 89.8167 20.348C85.8452 15.1192 80.8826 10.7238 75.2124 7.41289C69.5422 4.10194 63.2754 1.94025 56.7698 1.05124C51.7666 0.367541 46.6976 0.446843 41.7345 1.27873C39.2613 1.69328 37.813 4.19778 38.4501 6.62326C39.0873 9.04874 41.5694 10.4717 44.0505 10.1071C47.8511 9.54855 51.7191 9.52689 55.5402 10.0491C60.8642 10.7766 65.9928 12.5457 70.6331 15.2552C75.2735 17.9648 79.3347 21.5619 82.5849 25.841C84.9175 28.9121 86.7997 32.2913 88.1811 35.8758C89.083 38.2158 91.5421 39.6781 93.9676 39.0409Z"
                    fill="currentFill"
                  />
                </svg>
              </div>
            </>
          )}
        </div>
        {products && <ProductsGrid products={products} />}
        {outOfStockProducts.length > 0 && (
          <div className="mt-8">
            <div className="grid-title">
              {outOfStockProducts.length} old/out of stock products found
            </div>
            <ProductsGrid
              products={outOfStockProducts}
              titleAsSearchLink={false}
            />
          </div>
        )}
      </div>
    </StandardPageLayout>
  );
};

export async function getStaticProps() {
  const lastChecked = await DBGetMostRecentDate();
  return {
    props: {
      lastChecked,
    },
  };
}

export default ClientSearch;
