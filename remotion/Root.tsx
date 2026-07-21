import { Composition } from "remotion";
import { TitleCard } from "./compositions/TitleCard";
import { Chapter } from "./compositions/Chapter";
import { Outro } from "./compositions/Outro";
import { LowerThird } from "./compositions/LowerThird";
import { TITLE_CARD_DEFAULTS } from "./compositions/title-card.props";
import { CHAPTER_DEFAULTS } from "./compositions/chapter.props";
import { OUTRO_DEFAULTS } from "./compositions/outro.props";
import { LOWER_THIRD_DEFAULTS } from "./compositions/lower-third.props";
import { REMOTION_COMPOSITIONS, REMOTION_FPS } from "./registry";

// Registered for the server renderer. Width/height/duration are overridden per
// render so a title always matches the timeline's export dimensions.
export const RemotionRoot: React.FC = () => {
    return (
        <>
            <Composition
                id={REMOTION_COMPOSITIONS["title-card"].id}
                component={TitleCard}
                durationInFrames={REMOTION_COMPOSITIONS["title-card"].defaultDurationInFrames}
                fps={REMOTION_FPS}
                width={1920}
                height={1080}
                defaultProps={TITLE_CARD_DEFAULTS}
            />
            <Composition
                id={REMOTION_COMPOSITIONS.chapter.id}
                component={Chapter}
                durationInFrames={REMOTION_COMPOSITIONS.chapter.defaultDurationInFrames}
                fps={REMOTION_FPS}
                width={1920}
                height={1080}
                defaultProps={CHAPTER_DEFAULTS}
            />
            <Composition
                id={REMOTION_COMPOSITIONS.outro.id}
                component={Outro}
                durationInFrames={REMOTION_COMPOSITIONS.outro.defaultDurationInFrames}
                fps={REMOTION_FPS}
                width={1920}
                height={1080}
                defaultProps={OUTRO_DEFAULTS}
            />
            <Composition
                id={REMOTION_COMPOSITIONS["lower-third"].id}
                component={LowerThird}
                durationInFrames={REMOTION_COMPOSITIONS["lower-third"].defaultDurationInFrames}
                fps={REMOTION_FPS}
                width={1920}
                height={1080}
                defaultProps={LOWER_THIRD_DEFAULTS}
            />
        </>
    );
};
