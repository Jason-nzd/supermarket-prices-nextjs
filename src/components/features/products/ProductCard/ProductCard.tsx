import { useSyncExternalStore, useRef, useState } from "react";
import { Product } from "@/typings";
import ImageWithFallback from "@/components/common/ImageWithFallback";
import { Dialog, DialogPanel } from "@headlessui/react";
import ProductModal from "@/components/features/products/ProductCard/ProductModal";
import PriceTag from "@/components/features/products/ProductCard/PriceTag";
import dynamic from "next/dynamic";
import CardFooter from "@/components/features/products/ProductCard/CardFooter";

interface Props {
  product: Product;
}

// Lazy load in heavy chart.js from PriceHistoryChart
const DynamicChart = dynamic(() => import("@/components/features/charts/PriceChart"), {
  loading: () => <p>Loading...</p>,
  ssr: false,
});
interface ChartProps {
  product: Product;
  useLargeVersion: boolean;
}
function DynamicChartCall({ product }: ChartProps) {
  return <DynamicChart product={product} useLargeVersion={false} />;
}

const emptySubscribe = () => () => {};

function ProductCard({ product }: Props) {
  function handleClick() {
    setIsModalOpen(true);
  }
  const [isModalOpen, setIsModalOpen] = useState(false);
  const nowRef = useRef(0);
  const now = useSyncExternalStore(
    emptySubscribe,
    () => {
      if (nowRef.current === 0) nowRef.current = Date.now();
      return nowRef.current;
    },
    () => 0,
  );
  const msSinceChecked = now ? now - new Date(product.lastChecked).getTime() : 0;
  const isCurrent = now ? msSinceChecked <= 5 * 24 * 60 * 60 * 1000 : true;
  const weeksAgo = now ? Math.max(1, Math.floor(msSinceChecked / (1000 * 60 * 60 * 24 * 7))) : 1;

  return (
    <>
      <div className="product-card" onClick={handleClick} key={product.id}>
        {/* Title Div */}
        <div
          className="w-full min-h-12 py-2 px-3 rounded-t-2xl text-[#3C8DA3] text-md lg:text-sm
                text-center font-semibold leading-5 lg:leading-4 z-20 dark:text-zinc-300
                flex items-center justify-center"
        >
          <span className="w-full">{product.name}</span>
        </div>

        {/* Central Div containing image, chart, price info */}
        <div className="relative flex flex-auto w-full">
          {!isCurrent && (
            <div className="absolute inset-x-0 -top-[6px] z-30 flex justify-center pointer-events-none">
              <span className="rounded-full bg-white/25 px-2.5 py-1 text-[12px] font-medium leading-none text-[#6A9AA6] backdrop-blur-2xl dark:bg-black/15 dark:text-zinc-200 dark:backdrop-blur-3xl">
                Last Checked {weeksAgo} Week{weeksAgo === 1 ? "" : "s"} Ago
              </span>
            </div>
          )}
          {/* Image Div */}
          <div className="relative w-full ml-2">
            <ImageWithFallback
              id={product.id}
              src={"product-images/200/" + product.id + ".webp"}
              desaturate={!isCurrent}
              priority={true}
            />

            {/* Optional Size div overlaid on top of image */}
            {product.size && <div className="size-tag">{product.size}</div>}
          </div>
          <div className="w-3/6">
            {/* Price History Chart */}
            <div className="pl-2 pr-1 z-30 h-24 mb-4 mr-1">
              <DynamicChartCall product={product} useLargeVersion={false} />
            </div>

            <div className="flex flex-col items-center">
              {/* Price Tag */}
              <div className="mr-2 ml-auto">
                <PriceTag
                  priceHistory={product.priceHistory}
                  unitPrice={product.unitPrice}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Source Site Div */}
        <CardFooter product={product} />
      </div>

      <Dialog open={isModalOpen} onClose={() => setIsModalOpen(false)}>
        <div
          className="fixed inset-0 bg-black/20 backdrop-blur-none z-50"
          aria-hidden="true"
        />
        <div className="fixed inset-0 z-60 flex items-center justify-center">
          <DialogPanel>
            <ProductModal
              product={product}
              key={product.id}
              setIsModalOpen={setIsModalOpen}
            />
          </DialogPanel>
        </div>
      </Dialog>
    </>
  );
}

export default ProductCard;
