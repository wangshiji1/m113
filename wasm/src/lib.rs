use wasm_bindgen::prelude::*;
use serde::{Serialize, Deserialize};
use noise::{Perlin, MultiFractal, NoiseFn, Seedable};
use std::f64::consts::PI;
use std::io::Write;

#[wasm_bindgen]
#[derive(Serialize, Deserialize, Clone)]
pub struct TerrainData {
    width: usize,
    height: usize,
    height_map: Vec<f32>,
}

#[wasm_bindgen]
impl TerrainData {
    #[wasm_bindgen(constructor)]
    pub fn new(width: usize, height: usize) -> TerrainData {
        TerrainData {
            width,
            height,
            height_map: vec![0.0; width * height],
        }
    }

    #[wasm_bindgen]
    pub fn get_width(&self) -> usize {
        self.width
    }

    #[wasm_bindgen]
    pub fn get_height(&self) -> usize {
        self.height
    }

    #[wasm_bindgen]
    pub fn get_height_map_ptr(&self) -> *const f32 {
        self.height_map.as_ptr()
    }

    #[wasm_bindgen]
    pub fn set_height(&mut self, x: usize, y: usize, value: f32) {
        if x < self.width && y < self.height {
            self.height_map[y * self.width + x] = value;
        }
    }

    #[wasm_bindgen]
    pub fn get_height(&self, x: usize, y: usize) -> f32 {
        if x < self.width && y < self.height {
            self.height_map[y * self.width + x]
        } else {
            0.0
        }
    }

    #[wasm_bindgen]
    pub fn generate_perlin_noise(&mut self, seed: u32, scale: f64, octaves: usize, persistence: f64, lacunarity: f64) {
        let perlin = Perlin::new(seed);
        
        for y in 0..self.height {
            for x in 0..self.width {
                let mut amplitude = 1.0;
                let mut frequency = 1.0;
                let mut noise_height = 0.0;
                let mut max_value = 0.0;

                for _ in 0..octaves {
                    let sample_x = (x as f64 / scale) * frequency;
                    let sample_y = (y as f64 / scale) * frequency;
                    
                    let noise_value = perlin.get([sample_x, sample_y]);
                    noise_height += noise_value * amplitude;
                    
                    max_value += amplitude;
                    amplitude *= persistence;
                    frequency *= lacunarity;
                }

                self.height_map[y * self.width + x] = ((noise_height / max_value) + 1.0) as f32 / 2.0;
            }
        }
    }

    #[wasm_bindgen]
    pub fn brush_raise(&mut self, center_x: f32, center_y: f32, radius: f32, strength: f32, falloff: f32) {
        let min_x = ((center_x - radius).max(0.0) as usize).min(self.width - 1);
        let max_x = ((center_x + radius).ceil() as usize).min(self.width - 1);
        let min_y = ((center_y - radius).max(0.0) as usize).min(self.height - 1);
        let max_y = ((center_y + radius).ceil() as usize).min(self.height - 1);

        for y in min_y..=max_y {
            for x in min_x..=max_x {
                let dx = x as f32 - center_x;
                let dy = y as f32 - center_y;
                let distance = (dx * dx + dy * dy).sqrt();
                
                if distance <= radius {
                    let falloff_factor = 1.0 - (distance / radius).powf(falloff);
                    let index = y * self.width + x;
                    self.height_map[index] = (self.height_map[index] + strength * falloff_factor).clamp(0.0, 1.0);
                }
            }
        }
    }

    #[wasm_bindgen]
    pub fn brush_lower(&mut self, center_x: f32, center_y: f32, radius: f32, strength: f32, falloff: f32) {
        let min_x = ((center_x - radius).max(0.0) as usize).min(self.width - 1);
        let max_x = ((center_x + radius).ceil() as usize).min(self.width - 1);
        let min_y = ((center_y - radius).max(0.0) as usize).min(self.height - 1);
        let max_y = ((center_y + radius).ceil() as usize).min(self.height - 1);

        for y in min_y..=max_y {
            for x in min_x..=max_x {
                let dx = x as f32 - center_x;
                let dy = y as f32 - center_y;
                let distance = (dx * dx + dy * dy).sqrt();
                
                if distance <= radius {
                    let falloff_factor = 1.0 - (distance / radius).powf(falloff);
                    let index = y * self.width + x;
                    self.height_map[index] = (self.height_map[index] - strength * falloff_factor).clamp(0.0, 1.0);
                }
            }
        }
    }

    #[wasm_bindgen]
    pub fn smooth(&mut self, center_x: f32, center_y: f32, radius: f32) {
        let min_x = ((center_x - radius).max(0.0) as usize).min(self.width - 1);
        let max_x = ((center_x + radius).ceil() as usize).min(self.width - 1);
        let min_y = ((center_y - radius).max(0.0) as usize).min(self.height - 1);
        let max_y = ((center_y + radius).ceil() as usize).min(self.height - 1);

        let mut temp_map = self.height_map.clone();

        for y in min_y..=max_y {
            for x in min_x..=max_x {
                let mut sum = 0.0;
                let mut count = 0;

                for dy in -1..=1 {
                    for dx in -1..=1 {
                        let nx = (x as isize + dx).max(0).min(self.width as isize - 1) as usize;
                        let ny = (y as isize + dy).max(0).min(self.height as isize - 1) as usize;
                        sum += self.height_map[ny * self.width + nx];
                        count += 1;
                    }
                }

                temp_map[y * self.width + x] = sum / count as f32;
            }
        }

        self.height_map = temp_map;
    }

    #[wasm_bindgen]
    pub fn flatten(&mut self, center_x: f32, center_y: f32, radius: f32, target_height: f32) {
        let min_x = ((center_x - radius).max(0.0) as usize).min(self.width - 1);
        let max_x = ((center_x + radius).ceil() as usize).min(self.width - 1);
        let min_y = ((center_y - radius).max(0.0) as usize).min(self.height - 1);
        let max_y = ((center_y + radius).ceil() as usize).min(self.height - 1);

        for y in min_y..=max_y {
            for x in min_x..=max_x {
                let dx = x as f32 - center_x;
                let dy = y as f32 - center_y;
                let distance = (dx * dx + dy * dy).sqrt();
                
                if distance <= radius {
                    let index = y * self.width + x;
                    let current = self.height_map[index];
                    self.height_map[index] = current + (target_height - current) * 0.1;
                }
            }
        }
    }

    #[wasm_bindgen]
    pub fn generate_normals(&self, height_scale: f32) -> Vec<f32> {
        let mut normals = vec![0.0; self.width * self.height * 3];

        for y in 0..self.height {
            for x in 0..self.width {
                let h_l = if x > 0 { self.height_map[y * self.width + (x - 1)] } else { self.height_map[y * self.width + x] };
                let h_r = if x < self.width - 1 { self.height_map[y * self.width + (x + 1)] } else { self.height_map[y * self.width + x] };
                let h_d = if y > 0 { self.height_map[(y - 1) * self.width + x] } else { self.height_map[y * self.width + x] };
                let h_u = if y < self.height - 1 { self.height_map[(y + 1) * self.width + x] } else { self.height_map[y * self.width + x] };

                let nx = (h_l - h_r) * height_scale;
                let ny = 2.0;
                let nz = (h_d - h_u) * height_scale;

                let len = (nx * nx + ny * ny + nz * nz).sqrt();
                let idx = (y * self.width + x) * 3;
                normals[idx] = nx / len;
                normals[idx + 1] = ny / len;
                normals[idx + 2] = nz / len;
            }
        }

        normals
    }

    #[wasm_bindgen]
    pub fn generate_uvs(&self) -> Vec<f32> {
        let mut uvs = vec![0.0; self.width * self.height * 2];
        for y in 0..self.height {
            for x in 0..self.width {
                let idx = (y * self.width + x) * 2;
                uvs[idx] = x as f32 / (self.width - 1) as f32;
                uvs[idx + 1] = y as f32 / (self.height - 1) as f32;
            }
        }
        uvs
    }

    #[wasm_bindgen]
    pub fn get_vertices(&self, height_scale: f32) -> Vec<f32> {
        let mut vertices = vec![0.0; self.width * self.height * 3];
        for y in 0..self.height {
            for x in 0..self.width {
                let idx = (y * self.width + x) * 3;
                vertices[idx] = x as f32;
                vertices[idx + 1] = self.height_map[y * self.width + x] * height_scale;
                vertices[idx + 2] = y as f32;
            }
        }
        vertices
    }

    #[wasm_bindgen]
    pub fn get_indices(&self) -> Vec<u32> {
        let num_quads = (self.width - 1) * (self.height - 1);
        let mut indices = Vec::with_capacity(num_quads * 6);

        for y in 0..self.height - 1 {
            for x in 0..self.width - 1 {
                let top_left = (y * self.width + x) as u32;
                let top_right = (y * self.width + x + 1) as u32;
                let bottom_left = ((y + 1) * self.width + x) as u32;
                let bottom_right = ((y + 1) * self.width + x + 1) as u32;

                indices.push(top_left);
                indices.push(bottom_left);
                indices.push(top_right);
                indices.push(top_right);
                indices.push(bottom_left);
                indices.push(bottom_right);
            }
        }

        indices
    }

    #[wasm_bindgen]
    pub fn get_indices_lod(&self, lod_level: u32) -> Vec<u32> {
        let step = (1 << lod_level) as usize;
        let width_lod = (self.width - 1) / step + 1;
        let height_lod = (self.height - 1) / step + 1;
        let num_quads = (width_lod - 1) * (height_lod - 1);
        let mut indices = Vec::with_capacity(num_quads * 6);

        for y in 0..height_lod - 1 {
            for x in 0..width_lod - 1 {
                let top_left = (y * width_lod + x) as u32;
                let top_right = (y * width_lod + x + 1) as u32;
                let bottom_left = ((y + 1) * width_lod + x) as u32;
                let bottom_right = ((y + 1) * width_lod + x + 1) as u32;

                indices.push(top_left);
                indices.push(bottom_left);
                indices.push(top_right);
                indices.push(top_right);
                indices.push(bottom_left);
                indices.push(bottom_right);
            }
        }

        indices
    }

    #[wasm_bindgen]
    pub fn get_vertices_lod(&self, height_scale: f32, lod_level: u32) -> Vec<f32> {
        let step = (1 << lod_level) as usize;
        let width_lod = (self.width - 1) / step + 1;
        let height_lod = (self.height - 1) / step + 1;
        let mut vertices = vec![0.0; width_lod * height_lod * 3];

        for y in 0..height_lod {
            for x in 0..width_lod {
                let src_x = (x * step).min(self.width - 1);
                let src_y = (y * step).min(self.height - 1);
                let idx = (y * width_lod + x) * 3;
                vertices[idx] = src_x as f32;
                vertices[idx + 1] = self.height_map[src_y * self.width + src_x] * height_scale;
                vertices[idx + 2] = src_y as f32;
            }
        }

        vertices
    }

    #[wasm_bindgen]
    pub fn get_normals_lod(&self, height_scale: f32, lod_level: u32) -> Vec<f32> {
        let step = (1 << lod_level) as usize;
        let width_lod = (self.width - 1) / step + 1;
        let height_lod = (self.height - 1) / step + 1;
        let mut normals = vec![0.0; width_lod * height_lod * 3];

        for y in 0..height_lod {
            for x in 0..width_lod {
                let src_x = (x * step).min(self.width - 1);
                let src_y = (y * step).min(self.height - 1);

                let h_l = if src_x > 0 { self.height_map[src_y * self.width + (src_x - 1)] } else { self.height_map[src_y * self.width + src_x] };
                let h_r = if src_x < self.width - 1 { self.height_map[src_y * self.width + (src_x + 1)] } else { self.height_map[src_y * self.width + src_x] };
                let h_d = if src_y > 0 { self.height_map[(src_y - 1) * self.width + src_x] } else { self.height_map[src_y * self.width + src_x] };
                let h_u = if src_y < self.height - 1 { self.height_map[(src_y + 1) * self.width + src_x] } else { self.height_map[src_y * self.width + src_x] };

                let nx = (h_l - h_r) * height_scale;
                let ny = 2.0;
                let nz = (h_d - h_u) * height_scale;

                let len = (nx * nx + ny * ny + nz * nz).sqrt();
                let idx = (y * width_lod + x) * 3;
                normals[idx] = nx / len;
                normals[idx + 1] = ny / len;
                normals[idx + 2] = nz / len;
            }
        }

        normals
    }

    #[wasm_bindgen]
    pub fn get_uvs_lod(&self, lod_level: u32) -> Vec<f32> {
        let step = (1 << lod_level) as usize;
        let width_lod = (self.width - 1) / step + 1;
        let height_lod = (self.height - 1) / step + 1;
        let mut uvs = vec![0.0; width_lod * height_lod * 2];

        for y in 0..height_lod {
            for x in 0..width_lod {
                let idx = (y * width_lod + x) * 2;
                uvs[idx] = x as f32 / (width_lod - 1) as f32;
                uvs[idx + 1] = y as f32 / (height_lod - 1) as f32;
            }
        }

        uvs
    }

    #[wasm_bindgen]
    pub fn get_height_bilinear(&self, x: f32, y: f32, height_scale: f32) -> f32 {
        if x < 0.0 || y < 0.0 || x >= (self.width - 1) as f32 || y >= (self.height - 1) as f32 {
            return 0.0;
        }

        let x0 = x.floor() as usize;
        let y0 = y.floor() as usize;
        let x1 = (x0 + 1).min(self.width - 1);
        let y1 = (y0 + 1).min(self.height - 1);

        let fx = x - x0 as f32;
        let fy = y - y0 as f32;

        let h00 = self.height_map[y0 * self.width + x0];
        let h10 = self.height_map[y0 * self.width + x1];
        let h01 = self.height_map[y1 * self.width + x0];
        let h11 = self.height_map[y1 * self.width + x1];

        let h0 = h00 * (1.0 - fx) + h10 * fx;
        let h1 = h01 * (1.0 - fx) + h11 * fx;

        (h0 * (1.0 - fy) + h1 * fy) * height_scale
    }

    #[wasm_bindgen]
    pub fn get_normal_bilinear(&self, x: f32, y: f32, height_scale: f32) -> Vec<f32> {
        if x < 0.0 || y < 0.0 || x >= (self.width - 1) as f32 || y >= (self.height - 1) as f32 {
            return vec![0.0, 1.0, 0.0];
        }

        let x0 = x.floor() as usize;
        let y0 = y.floor() as usize;
        let x1 = (x0 + 1).min(self.width - 1);
        let y1 = (y0 + 1).min(self.height - 1);

        let fx = x - x0 as f32;
        let fy = y - y0 as f32;

        let sample_normal = |sx: usize, sy: usize| -> (f32, f32, f32) {
            let h_l = if sx > 0 { self.height_map[sy * self.width + (sx - 1)] } else { self.height_map[sy * self.width + sx] };
            let h_r = if sx < self.width - 1 { self.height_map[sy * self.width + (sx + 1)] } else { self.height_map[sy * self.width + sx] };
            let h_d = if sy > 0 { self.height_map[(sy - 1) * self.width + sx] } else { self.height_map[sy * self.width + sx] };
            let h_u = if sy < self.height - 1 { self.height_map[(sy + 1) * self.width + sx] } else { self.height_map[sy * self.width + sx] };

            let nx = (h_l - h_r) * height_scale;
            let ny = 2.0;
            let nz = (h_d - h_u) * height_scale;

            let len = (nx * nx + ny * ny + nz * nz).sqrt();
            (nx / len, ny / len, nz / len)
        };

        let (nx00, ny00, nz00) = sample_normal(x0, y0);
        let (nx10, ny10, nz10) = sample_normal(x1, y0);
        let (nx01, ny01, nz01) = sample_normal(x0, y1);
        let (nx11, ny11, nz11) = sample_normal(x1, y1);

        let nx0 = nx00 * (1.0 - fx) + nx10 * fx;
        let ny0 = ny00 * (1.0 - fx) + ny10 * fx;
        let nz0 = nz00 * (1.0 - fx) + nz10 * fx;
        let nx1 = nx01 * (1.0 - fx) + nx11 * fx;
        let ny1 = ny01 * (1.0 - fx) + ny11 * fx;
        let nz1 = nz01 * (1.0 - fx) + nz11 * fx;

        let nx = nx0 * (1.0 - fy) + nx1 * fy;
        let ny = ny0 * (1.0 - fy) + ny1 * fy;
        let nz = nz0 * (1.0 - fy) + nz1 * fy;

        let len = (nx * nx + ny * ny + nz * nz).sqrt();
        vec![nx / len, ny / len, nz / len]
    }

    #[wasm_bindgen]
    pub fn check_point_collision(&self, point_x: f32, point_y: f32, point_z: f32, height_scale: f32, tolerance: f32) -> bool {
        let terrain_y = self.get_height_bilinear(point_x, point_z, height_scale);
        (point_y - terrain_y).abs() <= tolerance
    }

    #[wasm_bindgen]
    pub fn check_sphere_collision(&self, center_x: f32, center_y: f32, center_z: f32, radius: f32, height_scale: f32) -> bool {
        let terrain_y = self.get_height_bilinear(center_x, center_z, height_scale);
        center_y - terrain_y < radius
    }

    #[wasm_bindgen]
    pub fn check_box_collision(
        &self,
        min_x: f32, min_y: f32, min_z: f32,
        max_x: f32, max_y: f32, max_z: f32,
        height_scale: f32
    ) -> bool {
        let step = 1.0;
        let mut x = min_x;
        while x <= max_x {
            let mut z = min_z;
            while z <= max_z {
                let terrain_y = self.get_height_bilinear(x, z, height_scale);
                if terrain_y > min_y && terrain_y < max_y {
                    return true;
                }
                if min_y > terrain_y && min_y < terrain_y + 0.1 {
                    return true;
                }
                z += step;
            }
            x += step;
        }
        false
    }

    #[wasm_bindgen]
    pub fn raycast_terrain(
        &self,
        origin_x: f32, origin_y: f32, origin_z: f32,
        dir_x: f32, dir_y: f32, dir_z: f32,
        height_scale: f32,
        max_distance: f32
    ) -> f32 {
        let dir_len = (dir_x * dir_x + dir_y * dir_y + dir_z * dir_z).sqrt();
        if dir_len < 0.0001 {
            return -1.0;
        }

        let ndx = dir_x / dir_len;
        let ndy = dir_y / dir_len;
        let ndz = dir_z / dir_len;

        let step = 0.5;
        let mut t = 0.0;
        while t < max_distance {
            let px = origin_x + ndx * t;
            let py = origin_y + ndy * t;
            let pz = origin_z + ndz * t;

            if px < 0.0 || pz < 0.0 || px >= (self.width - 1) as f32 || pz >= (self.height - 1) as f32 {
                return -1.0;
            }

            let terrain_y = self.get_height_bilinear(px, pz, height_scale);
            if py <= terrain_y + 0.01 {
                return t;
            }

            t += step;
        }

        -1.0
    }

    #[wasm_bindgen]
    pub fn get_max_lod_level(&self) -> u32 {
        let max_dim = self.width.max(self.height) as f32;
        (max_dim.log2() - 2.0).floor() as u32
    }

    #[wasm_bindgen]
    pub fn generate_texture_rgba(&self, texture_type: &str) -> Vec<u8> {
        let tex_width = self.width.min(512);
        let tex_height = self.height.min(512);
        let mut data = vec![0u8; tex_width * tex_height * 4];

        let step_x = self.width as f32 / tex_width as f32;
        let step_y = self.height as f32 / tex_height as f32;

        for ty in 0..tex_height {
            for tx in 0..tex_width {
                let sx = (tx as f32 * step_x) as usize;
                let sy = (ty as f32 * step_y) as usize;
                let h = self.height_map[sy * self.width + sx];
                
                let idx = (ty * tex_width + tx) * 4;
                let (r, g, b) = match texture_type {
                    "grass" => {
                        if h < 0.3 {
                            (100u8, 80u8, 60u8)
                        } else if h < 0.6 {
                            (34u8, 139u8, 34u8)
                        } else if h < 0.8 {
                            (128u8, 128u8, 128u8)
                        } else {
                            (255u8, 255u8, 255u8)
                        }
                    },
                    "rock" => {
                        let shade = (100.0 + h * 100.0) as u8;
                        (shade, shade, shade)
                    },
                    "snow" => {
                        let base = (200.0 + h * 55.0) as u8;
                        (base, base, (220.0 + h * 35.0) as u8)
                    },
                    _ => {
                        if h < 0.2 {
                            (64u8, 48u8, 32u8)
                        } else if h < 0.4 {
                            (139u8, 119u8, 42u8)
                        } else if h < 0.6 {
                            (86u8, 125u8, 70u8)
                        } else if h < 0.8 {
                            (100u8, 100u8, 100u8)
                        } else {
                            (245u8, 245u8, 245u8)
                        }
                    }
                };
                
                data[idx] = r;
                data[idx + 1] = g;
                data[idx + 2] = b;
                data[idx + 3] = 255u8;
            }
        }
        data
    }

    fn generate_png(&self, rgba_data: &[u8], width: u32, height: u32) -> Vec<u8> {
        let mut png = Vec::new();
        
        png.extend_from_slice(&[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
        
        fn write_chunk(png: &mut Vec<u8>, chunk_type: &[u8; 4], data: &[u8]) {
            png.extend_from_slice(&(data.len() as u32).to_be_bytes());
            png.extend_from_slice(chunk_type);
            png.extend_from_slice(data);
            
            let mut crc = 0xFFFFFFFFu32;
            for &b in chunk_type.iter().chain(data.iter()) {
                crc ^= b as u32;
                for _ in 0..8 {
                    if crc & 1 == 1 {
                        crc = (crc >> 1) ^ 0xEDB88320;
                    } else {
                        crc >>= 1;
                    }
                }
            }
            png.extend_from_slice(&(crc ^ 0xFFFFFFFF).to_be_bytes());
        }
        
        let mut ihdr = Vec::new();
        ihdr.extend_from_slice(&width.to_be_bytes());
        ihdr.extend_from_slice(&height.to_be_bytes());
        ihdr.extend_from_slice(&[8, 6, 0, 0, 0]);
        write_chunk(&mut png, b"IHDR", &ihdr);
        
        let mut raw_data = Vec::with_capacity((width * height * 4 + height) as usize);
        for y in 0..height {
            raw_data.push(0);
            let start = (y * width * 4) as usize;
            raw_data.extend_from_slice(&rgba_data[start..start + (width * 4) as usize]);
        }
        
        let compressed = deflate(&raw_data);
        write_chunk(&mut png, b"IDAT", &compressed);
        
        write_chunk(&mut png, b"IEND", &[]);
        
        png
    }

    #[wasm_bindgen]
    pub fn export_glb(&self, height_scale: f32, texture_type: &str) -> Vec<u8> {
        let vertices = self.get_vertices(height_scale);
        let normals = self.generate_normals(height_scale);
        let uvs = self.generate_uvs();
        let indices = self.get_indices();
        
        let tex_width = self.width.min(512) as u32;
        let tex_height = self.height.min(512) as u32;
        let rgba_data = self.generate_texture_rgba(texture_type);
        let png_data = self.generate_png(&rgba_data, tex_width, tex_height);
        
        let mut binary_data = Vec::new();
        for v in &vertices {
            binary_data.extend_from_slice(&v.to_le_bytes());
        }
        for n in &normals {
            binary_data.extend_from_slice(&n.to_le_bytes());
        }
        for uv in &uvs {
            binary_data.extend_from_slice(&uv.to_le_bytes());
        }
        for i in &indices {
            binary_data.extend_from_slice(&i.to_le_bytes());
        }
        while binary_data.len() % 4 != 0 {
            binary_data.push(0);
        }
        
        let png_offset = binary_data.len();
        binary_data.extend_from_slice(&png_data);
        while binary_data.len() % 4 != 0 {
            binary_data.push(0);
        }

        let vertex_count = vertices.len() / 3;
        let vertices_byte_len = vertices.len() * 4;
        let normals_byte_len = normals.len() * 4;
        let uvs_byte_len = uvs.len() * 4;
        let indices_byte_len = indices.len() * 4;
        let png_byte_len = png_data.len();

        let json_str = format!(
            r#"{{
                "asset": {{"version": "2.0", "generator": "terrain-editor"}},
                "scene": 0,
                "scenes": [{{"nodes": [0]}}],
                "nodes": [{{"mesh": 0}}],
                "meshes": [{{
                    "primitives": [{{
                        "attributes": {{"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2}},
                        "indices": 3,
                        "material": 0
                    }}]
                }}],
                "materials": [{{
                    "pbrMetallicRoughness": {{
                        "baseColorTexture": {{"index": 0}},
                        "baseColorFactor": [1.0, 1.0, 1.0, 1.0],
                        "metallicFactor": 0.0,
                        "roughnessFactor": 0.8
                    }}
                }}],
                "textures": [{{
                    "source": 0,
                    "sampler": 0
                }}],
                "images": [{{
                    "bufferView": 4,
                    "mimeType": "image/png",
                    "name": "terrain_texture"
                }}],
                "samplers": [{{
                    "magFilter": 9729,
                    "minFilter": 9987,
                    "wrapS": 10497,
                    "wrapT": 10497
                }}],
                "accessors": [
                    {{"bufferView": 0, "componentType": 5126, "count": {}, "type": "VEC3", "max": [{}, {}, {}], "min": [{}, {}, {}]}},
                    {{"bufferView": 1, "componentType": 5126, "count": {}, "type": "VEC3", "max": [1.0, 1.0, 1.0], "min": [-1.0, -1.0, -1.0]}},
                    {{"bufferView": 2, "componentType": 5126, "count": {}, "type": "VEC2", "max": [1.0, 1.0], "min": [0.0, 0.0]}},
                    {{"bufferView": 3, "componentType": 5125, "count": {}, "type": "SCALAR", "max": [{}], "min": [0]}}
                ],
                "bufferViews": [
                    {{"buffer": 0, "byteOffset": 0, "byteLength": {}, "target": 34962}},
                    {{"buffer": 0, "byteOffset": {}, "byteLength": {}, "target": 34962}},
                    {{"buffer": 0, "byteOffset": {}, "byteLength": {}, "target": 34962}},
                    {{"buffer": 0, "byteOffset": {}, "byteLength": {}, "target": 34963}},
                    {{"buffer": 0, "byteOffset": {}, "byteLength": {}}}
                ],
                "buffers": [{{"byteLength": {}}}]
            }}"#,
            vertex_count,
            self.width as f32, height_scale, self.height as f32,
            0.0, 0.0, 0.0,
            vertex_count,
            vertex_count,
            indices.len(),
            vertex_count as u32 - 1,
            vertices_byte_len,
            vertices_byte_len,
            normals_byte_len,
            vertices_byte_len + normals_byte_len,
            uvs_byte_len,
            vertices_byte_len + normals_byte_len + uvs_byte_len,
            indices_byte_len,
            png_offset,
            png_byte_len,
            binary_data.len()
        );

        let json_minified: String = json_str.chars().filter(|c| !c.is_whitespace()).collect();
        let mut json_bin = json_minified.into_bytes();
        while json_bin.len() % 4 != 0 {
            json_bin.push(0x20);
        }

        let total_length = 12 + 8 + json_bin.len() + 8 + binary_data.len();
        
        let mut result = Vec::new();
        result.extend_from_slice(b"glTF");
        result.extend_from_slice(&2u32.to_le_bytes());
        result.extend_from_slice(&(total_length as u32).to_le_bytes());
        
        result.extend_from_slice(&(json_bin.len() as u32).to_le_bytes());
        result.extend_from_slice(b"JSON");
        result.extend_from_slice(&json_bin);
        
        result.extend_from_slice(&(binary_data.len() as u32).to_le_bytes());
        result.extend_from_slice(b"BIN\0");
        result.extend_from_slice(&binary_data);

        result
    }

    #[wasm_bindgen]
    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_default()
    }

    #[wasm_bindgen]
    pub fn from_json(json: &str) -> Option<TerrainData> {
        serde_json::from_str(json).ok()
    }
}

#[wasm_bindgen]
pub fn create_terrain(width: usize, height: usize) -> TerrainData {
    TerrainData::new(width, height)
}

#[wasm_bindgen(start)]
pub fn main() {
    console_error_panic_hook::set_once();
}

fn deflate(data: &[u8]) -> Vec<u8> {
    let mut result = Vec::new();
    result.push(0x78);
    result.push(0x9C);

    let mut adler = 1u32;
    let mut s1 = 1u32;
    let mut s2 = 0u32;
    for &byte in data {
        s1 = (s1 + byte as u32) % 65521;
        s2 = (s2 + s1) % 65521;
    }
    adler = (s2 << 16) | s1;

    let mut i = 0;
    let len = data.len();
    while i < len {
        let block_len = (len - i).min(65535);
        let is_last = i + block_len >= len;
        result.push(if is_last { 0x01 } else { 0x00 });
        result.extend_from_slice(&(block_len as u16).to_le_bytes());
        result.extend_from_slice(&(!(block_len as u16)).to_le_bytes());
        result.extend_from_slice(&data[i..i + block_len]);
        i += block_len;
    }

    result.extend_from_slice(&adler.to_be_bytes());
    result
}
