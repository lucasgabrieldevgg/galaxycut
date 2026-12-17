import { describe, expect, it } from "vitest";
import { normalizeCrop, cropSourceRect, blendToComposite, cloneClip, makeClip } from "./types";
describe("crop/flip/blend", () => {
  it("clamps crop", () => expect(normalizeCrop({left:-1,right:9,top:.2})).toEqual({left:0,right:.45,top:.2,bottom:0}));
  it("source rect", () => expect(cropSourceRect(1000,500,{left:.1,right:.1,top:.2,bottom:0})).toEqual({sx:100,sy:100,sw:800,sh:400}));
  it("blend", () => { expect(blendToComposite()).toBe("source-over"); expect(blendToComposite("screen")).toBe("screen"); });
  it("clone preserves", () => { const c=makeClip({kind:"image",trackId:"T",start:0,duration:1,crop:{left:.1,right:0,top:0,bottom:0},flipH:true,blendMode:"overlay"}); const d=cloneClip(c); expect(d.crop).toEqual(c.crop); expect(d.crop).not.toBe(c.crop); expect(d.flipH).toBe(true); });
});
import { volumeAt } from "./types";
describe("envelope",()=>{it("interpola",()=>{expect(volumeAt({volume:1,start:10,volumeEnvelope:[{time:0,value:0},{time:2,value:2}]},11)).toBe(1)})});
