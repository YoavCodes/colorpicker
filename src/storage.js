"use strict";

const electronStorage = require("electron-json-storage");
const { dialog } = require("electron");
const fs = require("fs");
const path = require("path");

let storage;
const defaultStorage = require("./defaults")();

/**
 * [init - init storage]
 * @return {Promise} [promise when initialized]
 */
let init = () =>
  new Promise((resolve, reject) =>
    electronStorage.has("colorpicker", (err, exist) => {
      if (err) {
        fs.rmSync(path.join(electronStorage.getDefaultDataPath(), "colorpicker.json"));
      }
      if (exist) { resolve(fetch()); }
      else {
        storage = defaultStorage;
        resolve(save());
      }
    })
  );

/**
 * [fetch - fetch storage]
 * @return {Promise} [promise when fetched]
 */
let fetch = () =>
  new Promise((resolve, reject) => {
    electronStorage.get("colorpicker", (err, data) => {
      if (err) {
        fs.rmSync(path.join(electronStorage.getDefaultDataPath(), "colorpicker.json"));
        storage = defaultStorage;
        return resolve(false);
      }
      storage = defaultStorage;
      for (let key in defaultStorage.colorpicker) {
        if (!data.colorpicker) { return; }
        if (!data.colorpicker.hasOwnProperty(key)) {
          data.colorpicker[key] = defaultStorage.colorpicker[key];
        }
      }
      for (let key in defaultStorage.picker) {
        if (!data.picker) { return; }
        if (!data.picker.hasOwnProperty(key)) {
          data.picker[key] = defaultStorage.picker[key];
        }
      }
      for (let key in defaultStorage.colorsbook) {
        if (!data.colorsbook) { return; }
        if (!data.colorsbook.hasOwnProperty(key)) {
          data.colorsbook[key] = defaultStorage.colorsbook[key];
        }
      }
      storage = data;
      resolve(true);
    });
  });

/**
 * [get - return settings of target browser]
 * @param  {string} el      [element to get]
 * @param  {string} name    [name of the target browser]
 * @return {string|Object}  [settings string or object]
 */
let get = (el, name) => {
  if (!name) { name = "colorpicker"; }
  if (storage[name]) {
    return storage[name][el] !== null || storage[name][el] !== undefined
      ? storage[name][el]
      : {};
  } else {
    return {};
  }
};

/**
 * [add - add object settings to storage]
 * @param {Object} payload [object setting to add & save]
 * @param {string} name    [name of the target browser]
 */
let add = (payload, name) =>
  new Promise((resolve, reject) => {
    if (!name) { name = "colorpicker"; }
    Object.assign(storage[name], payload);
    resolve(save());
  });

/**
 * [save - save current storage]
 * @return {Promise} [promise when saved]
 */
let save = () =>
  new Promise((resolve, reject) => {
    electronStorage.set("colorpicker", storage, (err, data) => {
      if (err) { throw err; }
      resolve(true);
    });
  });

/**
 * [reset - reset storage to default]
 */
let reset = () => {
  electronStorage.remove("colorpicker");
  storage = defaultStorage;
  save();
};

module.exports = {
  init: init,
  get: get,
  add: add,
  reset: reset,
};
