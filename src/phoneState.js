/*
    Vator Master - the phone's state
    Which tab is open, how far each is scrolled, where the phone is on screen, and the clicks
    meant for it.
*/

import {
    clamp, mainCanvasSize, max, min, mousePosScreen, mouseWasPressed, mouseWheel, timeDelta, vec2,
} from 'littlejsengine';
import { gameState } from './state.js';
import { gesture, touchMode } from './pointer.js';
import { MOUSE_SIZES, TOUCH_SIZES } from './theme.js';

export const PHONE_W = 300;

export const phone =
{
    tab: 'feed',
    scroll: {feed: 0, shop: 0, control: 0, report: 0},
    contentHeight: {},
    x: 0, y: 0, s: 1, h: 700,    // on screen rect, s is screen pixels per phone unit
    click: undefined,            // screen position of a click waiting to be handled
    clip: undefined,             // {y, h} of the tab's content while it is drawn, clicks outside it miss
    unread: 0,
    flash: 0,
};

// a phone on its side, which has no height to spare
export const isLowScreen = ()=> touchMode && mainCanvasSize.y < 520;

export function phoneLayout()
{
    const {x: width, y: height} = mainCanvasSize;
    if (isLowScreen())
        phone.s = min(clamp(height / 360, .9, 1.15), width * .42 / PHONE_W);
    else
        phone.s = min(clamp(height / 700, .62, 1.5), width * .36 / PHONE_W);
    phone.h = (mainCanvasSize.y - 16) / phone.s;
    phone.x = mainCanvasSize.x - PHONE_W * phone.s - 8;
    phone.y = 8;
}

// the title screen has the whole window to itself
export const phoneShows = ()=> gameState !== 'title';
export const phoneScreenWidth = ()=> phoneShows() ? PHONE_W * phone.s + 16 : 0;
export const uiSizes = ()=> touchMode ? TOUCH_SIZES : MOUSE_SIZES;
export const onPhone = (pos)=> phoneShows() && pos.x >= phone.x - 4;
export const mouseOverPhone = ()=> mousePosScreen.x >= phone.x - 4;

// a screen position in phone units
const phonePoint = (pos)=> vec2((pos.x - phone.x) / phone.s, (pos.y - phone.y) / phone.s);
export const phoneMouse = ()=> phonePoint(mousePosScreen);

// called while the game updates, as clicks and the wheel only last for one update
export function phoneInput()
{
    if (touchMode)
        phoneTouch();
    else
    {
        if (mouseWasPressed(0) && mouseOverPhone())
            phone.click = phoneMouse();
        if (mouseWheel && mouseOverPhone())
            scrollTab(mouseWheel * 46);
    }
    phone.flash = max(0, phone.flash - timeDelta * 2);
}

function scrollTab(amount)
{
    const tab = phone.tab;
    phone.scroll[tab] = max(0, phone.scroll[tab] + amount);
}

// a slow press is still a press here, only a finger that moves scrolls
function phoneTouch()
{
    if (!onPhone(gesture.from))
        return;
    if (gesture.tap)
        phone.click = phonePoint(gesture.tap);
    if (gesture.kind === 'drag')
        scrollTab(-gesture.moved.y / phone.s);
}

export function phoneNotifyReview(review)
{
    if (phone.tab !== 'feed')
        ++phone.unread;
    phone.flash = review.vip ? 1 : phone.flash;
    phone.scroll.feed = phone.scroll.feed > 0 ? phone.scroll.feed + 50 : 0; // keep reading where you were
}

export function phoneTakeClick(x, y, w, h)
{
    const c = phone.click;
    if (!c || c.x < x || c.x > x + w || c.y < y || c.y > y + h)
        return false;
    if (phone.clip && (c.y < phone.clip.y || c.y > phone.clip.y + phone.clip.h))
        return false;
    phone.click = undefined;
    return true;
}
