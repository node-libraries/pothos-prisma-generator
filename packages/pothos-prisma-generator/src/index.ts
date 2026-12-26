import SchemaBuilder from "@pothos/core";
import { PothosPrismaGenerator } from "./PothosPrismaGenerator.js";

export * from "./global-types.js";
export * from "./libs/operations.js";
export { PrismaGenerator, type ModelData } from "./generator.js";

const pluginName = "pothosPrismaGenerator" as const;
const allowPluginReRegistration = SchemaBuilder.allowPluginReRegistration;
SchemaBuilder.allowPluginReRegistration = true;
SchemaBuilder.registerPlugin(pluginName, PothosPrismaGenerator);
SchemaBuilder.allowPluginReRegistration = allowPluginReRegistration;
export default pluginName;
