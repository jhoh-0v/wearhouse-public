import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
from PIL import Image

from ai.pipelines.train_clothing_category_classifier import (
    FashionProductSample,
    TrainingArrays,
    build_manifest_embeddings,
    canonical_category_from_fashion_product,
    expand_with_augmentations,
    merge_training_arrays,
    resolve_training_device,
    train_artifact_from_arrays,
)


class ClothingCategoryClassifierTrainingTest(unittest.TestCase):
    def test_fashion_product_category_mapping_uses_v1_categories(self):
        self.assertEqual(
            canonical_category_from_fashion_product({
                "articleType": "Blazers",
                "subCategory": "Topwear",
                "productDisplayName": "Navy office blazer",
            }),
            "outerwear",
        )
        self.assertEqual(
            canonical_category_from_fashion_product({
                "articleType": "Boots",
                "subCategory": "Shoes",
                "productDisplayName": "Black ankle boots",
            }),
            "boots",
        )
        self.assertEqual(
            canonical_category_from_fashion_product({
                "articleType": "Sandals",
                "subCategory": "Shoes",
                "productDisplayName": "Crocs Dora Boots Pink Sandals",
            }),
            "shoes",
        )
        self.assertEqual(
            canonical_category_from_fashion_product({
                "articleType": "Formal Shoes",
                "subCategory": "Shoes",
                "productDisplayName": "Homme Men Black Formal Ankle Boots",
            }),
            "boots",
        )
        self.assertEqual(
            canonical_category_from_fashion_product({
                "articleType": "Tshirts",
                "subCategory": "Topwear",
                "productDisplayName": "Puma Men Boot Red T-shirt",
            }),
            "top",
        )
        self.assertIsNone(
            canonical_category_from_fashion_product({
                "articleType": "Socks",
                "masterCategory": "Accessories",
                "productDisplayName": "Puma Men Pack of 3 Socks",
            })
        )
        self.assertEqual(
            canonical_category_from_fashion_product({
                "articleType": "Lipstick",
                "masterCategory": "Personal Care",
                "productDisplayName": "Matte lipstick",
            }),
            None,
        )

    def test_train_artifact_from_arrays_outputs_canonical_classifier(self):
        embeddings = []
        labels = []
        splits = []
        samples = []
        for category_index, category in enumerate((
            "top",
            "bottom",
            "outerwear",
            "dress",
            "shoes",
            "boots",
            "bag",
            "accessory",
        )):
            for example_index in range(6):
                vector = np.zeros(8, dtype=np.float32)
                vector[category_index] = 1.0
                vector[(category_index + 1) % 8] = 0.04 * example_index
                embeddings.append(vector)
                labels.append(category_index)
                splits.append("validation" if example_index == 5 else "train")
                samples.append(FashionProductSample(example_index, category, category, category))

        artifact = train_artifact_from_arrays(
            TrainingArrays(
                np.asarray(embeddings, dtype=np.float32),
                np.asarray(labels, dtype=np.int64),
                np.asarray(splits),
                tuple(samples),
            ),
            {"dataset_name": "unit"},
            epochs=120,
            learning_rate=0.08,
            weight_decay=0.0,
            seed=12,
        )

        self.assertEqual(artifact["version"], "clothing_category_classifier_v1")
        self.assertEqual(artifact["categories"][2], "outerwear")
        self.assertGreaterEqual(
            artifact["training_summary"]["evaluation"]["validation"]["accuracy"],
            0.95,
        )

    def test_expand_with_augmentations_preserves_label_and_marks_augmented_rows(self):
        from PIL import Image

        rows = [(
            FashionProductSample(1, "boots", "Boots", "Black boots"),
            Image.new("RGB", (24, 24), "black"),
        )]

        expanded = expand_with_augmentations(rows, 3)

        self.assertEqual([sample.label for sample, _image in expanded], ["boots", "boots", "boots"])
        self.assertEqual([sample.augmentation_index for sample, _image in expanded], [0, 1, 2])

    def test_build_manifest_embeddings_reads_masked_crop_manifest_rows(self):
        class FakeTagger:
            def image_embedding(self, image):
                width, height = image.size
                return np.asarray([width / 100.0, height / 100.0, 1.0], dtype=np.float32)

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            image_path = root / "shoe.jpg"
            Image.new("RGB", (50, 80), "white").save(image_path)
            manifest = root / "manifest.json"
            manifest.write_text(
                """
                {
                  "source": "fashionpedia",
                  "source_license": "annotations_ontology_cc_by_4_0_images_follow_original_source_terms",
                  "items": [
                    {
                      "file": "%s",
                      "expected_category": "shoes",
                      "source": "fashionpedia",
                      "source_category": "shoe",
                      "source_annotation_id": 77
                    }
                  ]
                }
                """
                % str(image_path).replace("\\", "\\\\"),
                encoding="utf-8",
            )

            arrays, stats = build_manifest_embeddings(manifest, "validation", tagger=FakeTagger())

            self.assertEqual((1, 3), arrays.embeddings.shape)
            self.assertEqual(["validation"], arrays.splits.tolist())
            self.assertEqual("shoes", arrays.samples[0].label)
            self.assertEqual("fashionpedia", arrays.samples[0].source)
            self.assertEqual({"shoes": 1}, stats["counts"])
            self.assertEqual("fashionpedia", stats["source"])
            self.assertEqual(
                "annotations_ontology_cc_by_4_0_images_follow_original_source_terms",
                stats["source_license"],
            )

    def test_merge_training_arrays_combines_embeddings_and_samples(self):
        first = TrainingArrays(
            np.asarray([[1.0, 0.0]], dtype=np.float32),
            np.asarray([0], dtype=np.int64),
            np.asarray(["train"]),
            (FashionProductSample(1, "top", "top", "top"),),
        )
        second = TrainingArrays(
            np.asarray([[0.0, 1.0]], dtype=np.float32),
            np.asarray([1], dtype=np.int64),
            np.asarray(["validation"]),
            (FashionProductSample(2, "bottom", "bottom", "bottom"),),
        )

        merged = merge_training_arrays([first, second])

        self.assertEqual((2, 2), merged.embeddings.shape)
        self.assertEqual([0, 1], merged.labels.tolist())
        self.assertEqual(["train", "validation"], merged.splits.tolist())
        self.assertEqual(["top", "bottom"], [sample.label for sample in merged.samples])

    def test_training_device_defaults_to_cpu_and_requires_explicit_gpu(self):
        self.assertEqual("cpu", resolve_training_device(None))
        self.assertEqual("cpu", resolve_training_device(""))
        self.assertEqual("cpu", resolve_training_device("directml"))
        self.assertEqual("cuda", resolve_training_device("cuda"))
        self.assertEqual("cuda", resolve_training_device("gpu"))
        self.assertEqual("auto", resolve_training_device("auto"))


if __name__ == "__main__":
    unittest.main()
