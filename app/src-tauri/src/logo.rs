//! Bounded favicon download, local cache and accessible dominant color.

use serde::{Deserialize, Serialize};
use std::hash::{Hash, Hasher};
use std::time::Duration;

#[derive(Deserialize, Serialize, Clone, Debug)]
pub struct Logo {
    pub path: String,
    pub color: String,
}

/// Darken a color until white text meets WCAG's 4.5:1 contrast threshold.
pub fn accessible_color(mut rgb: [u8; 3]) -> [u8; 3] {
    fn luminance(rgb: [u8; 3]) -> f64 {
        let channels = rgb.map(|value| {
            let channel = value as f64 / 255.0;
            if channel <= 0.04045 {
                channel / 12.92
            } else {
                ((channel + 0.055) / 1.055).powf(2.4)
            }
        });
        0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2]
    }
    while 1.05 / (luminance(rgb) + 0.05) < 4.5 {
        rgb = rgb.map(|channel| ((channel as f64) * 0.92).round() as u8);
    }
    rgb
}

/// Find the average of opaque, visibly saturated pixels, ignoring transparent and gray pixels.
pub fn dominant_color(image: &image::DynamicImage) -> Option<[u8; 3]> {
    let mut total = [0_u64; 3];
    let mut count = 0_u64;
    for pixel in image.to_rgba8().pixels() {
        let [red, green, blue, alpha] = pixel.0;
        if alpha < 160 {
            continue;
        }
        let maximum = red.max(green).max(blue);
        let minimum = red.min(green).min(blue);
        if maximum == 0 || (maximum - minimum) < 35 {
            continue;
        }
        total[0] += red as u64;
        total[1] += green as u64;
        total[2] += blue as u64;
        count += 1;
    }
    (count > 0).then(|| total.map(|value| (value / count) as u8))
}

/// Smallest logo side in pixels worth showing instead of initials.
const MIN_LOGO_SIDE: u32 = 48;

pub async fn fetch(url: &str, cache_directory: &std::path::Path) -> Option<Logo> {
    let parsed = reqwest::Url::parse(url).ok()?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return None;
    }
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(5))
        .redirect(reqwest::redirect::Policy::limited(5))
        .build()
        .ok()?;
    let response = client
        .get(parsed)
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?;
    if response
        .content_length()
        .is_some_and(|length| length > 512 * 1024)
    {
        return None;
    }
    let bytes = response.bytes().await.ok()?;
    if bytes.len() > 512 * 1024 {
        return None;
    }
    let decoded = image::load_from_memory(&bytes).ok()?;
    // Een favicon van 16 px ziet er opgeschaald slechter uit dan de initialen.
    if decoded.width().min(decoded.height()) < MIN_LOGO_SIDE {
        return None;
    }
    // Zwart-witte logo's hebben geen kleur; dan valt de badge terug op de naamkleur.
    let color = dominant_color(&decoded).map(accessible_color);
    let mut hasher = std::collections::hash_map::DefaultHasher::new();
    url.hash(&mut hasher);
    let extension = image::guess_format(&bytes)
        .ok()?
        .extensions_str()
        .first()
        .copied()
        .unwrap_or("img");
    std::fs::create_dir_all(cache_directory).ok()?;
    let path = cache_directory.join(format!("{:016x}.{extension}", hasher.finish()));
    if !path.exists() {
        std::fs::write(&path, bytes).ok()?;
    }
    Some(Logo {
        path: path.to_string_lossy().into_owned(),
        color: color
            .map(|rgb| format!("#{:02X}{:02X}{:02X}", rgb[0], rgb[1], rgb[2]))
            .unwrap_or_default(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn darkens_color_to_white_contrast() {
        let color = accessible_color([245, 40, 35]);
        let image =
            image::DynamicImage::ImageRgb8(image::RgbImage::from_pixel(1, 1, image::Rgb(color)));
        assert!(dominant_color(&image).is_some());
        let relative = |channel: u8| {
            let v = channel as f64 / 255.0;
            if v <= 0.04045 {
                v / 12.92
            } else {
                ((v + 0.055) / 1.055).powf(2.4)
            }
        };
        let luminance =
            0.2126 * relative(color[0]) + 0.7152 * relative(color[1]) + 0.0722 * relative(color[2]);
        assert!(1.05 / (luminance + 0.05) >= 4.5);
    }

    #[test]
    fn computes_dominant_saturated_color_from_generated_image() {
        let image = image::DynamicImage::ImageRgba8(image::RgbaImage::from_pixel(
            2,
            2,
            image::Rgba([20, 120, 230, 255]),
        ));
        assert_eq!(dominant_color(&image), Some([20, 120, 230]));
    }
}
