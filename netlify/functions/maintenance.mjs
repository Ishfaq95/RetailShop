import { runMaintenance } from "../../dist/functions/serverless.cjs";

export default async (_request, context) => {
  await runMaintenance(context);
};

export const config = {
  schedule: "*/10 * * * *",
};
