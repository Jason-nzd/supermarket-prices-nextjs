import { GetStaticPaths, GetStaticProps } from "next";
import { Product } from "@/typings";
import ProductsGrid from "@/components/features/products/ProductGrid";
import { DBFetchProducts, DBGetMostRecentDate } from "@/lib/db/cosmos";
import { sortProductsByUnitPrice } from "@/lib/utils";
import StandardPageLayout from "@/components/layout/StandardPageLayout";
import { useRouter } from "next/router";
import _ from "lodash";

interface Props {
  products: Product[];
  lastChecked: string;
}

const Fruit = ({ products, lastChecked }: Props) => {
  const router = useRouter();
  const { fruit } = router.query;
  const fruitTitle: string = fruit as string;

  return (
    <StandardPageLayout lastUpdatedDate={lastChecked}>
      <ProductsGrid
        titles={[_.startCase(fruitTitle)]}
        products={products}
      />
    </StandardPageLayout>
  );
};

const fruitNames = ["apples", "bananas"];

// getAllStaticPaths()
// -------------------
// Takes an array of categories, and returns them in { path } format needed for static generation
export function getAllStaticPaths() {
  return fruitNames.map((name) => {
    return {
      params: {
        fruit: name,
      },
    };
  });
}

// Build static pages for all paths such /products/fruit/kiwifruit
export const getStaticPaths: GetStaticPaths = async () => {
  return {
    paths: getAllStaticPaths(),
    fallback: false,
  };
};

export const getStaticProps: GetStaticProps = async ({ params }) => {
  const searchTerm = (params?.fruit as string) || "";
  const excludeRegex = ""; // keep existing behavior (no exclude terms)

  let products = await DBFetchProducts({
    category: "fruit",
    maxItems: 300,
  });

  // Match previous DBFetchByNameAndExcludeRegex behavior: name must contain term,
  // optionally exclude by regex, sort by unit price, limit to 30.
  const includeTerm = searchTerm.toLowerCase();
  products = products.filter((product) => {
    const name = product.name.toLowerCase();
    if (excludeRegex.length > 2) {
      return name.includes(includeTerm) && !name.match(excludeRegex);
    }
    return name.includes(includeTerm);
  });
  products = sortProductsByUnitPrice(products).slice(0, 30);

  // Store date, to be displayed in static page title bar
  const lastChecked = await DBGetMostRecentDate();

  return {
    props: {
      products,
      lastChecked,
    },
  };
};

export default Fruit;
