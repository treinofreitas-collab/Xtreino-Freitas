import { Router, type IRouter } from "express";
import healthRouter from "./health";
import paymentRouter from "./payment";
import freeFireScoringRouter from "./freefire-scoring";
import freeFireTeamLogoRouter from "./freefire-team-logo";
import freeFireTeamSessionsRouter from "./freefire-team-sessions";
import specLogosRouter from "./spec-logos";
import campSeason8BannerLogoRouter from "./camp-season-8-banner-logo";

const router: IRouter = Router();

router.use(healthRouter);
router.use(paymentRouter);
router.use(freeFireScoringRouter);
router.use(freeFireTeamLogoRouter);
router.use(freeFireTeamSessionsRouter);
router.use(specLogosRouter);
router.use(campSeason8BannerLogoRouter);

export default router;
