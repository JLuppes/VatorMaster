import { engineInit, setDebugWatermark } from 'littlejsengine';
import { gameInit, gameUpdate, gameUpdatePost, gameRender, gameRenderPost } from './game.js';

setDebugWatermark(false);

// every picture is drawn in code, so there are no images to load
engineInit(gameInit, gameUpdate, gameUpdatePost, gameRender, gameRenderPost);
